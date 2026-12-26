/* ===== Логика сетевых комнат (без HTTP и DOM) =====
   Одна комната — одна партия двух игроков: белые и чёрные.
   Игра может быть «шашки» или «шахматы» (поле game). Правила берутся из тех же
   js/core/rules.js и js/chess/rules.js, что и в браузере, поэтому сервер не даёт
   сделать недопустимый ход и сам определяет результат партии. */
'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');

// --- подключаем правила как обычные <script> в отдельных контекстах
const ctx=vm.createContext({});
const rulesPath=path.join(__dirname,'..','js','core','rules.js');
vm.runInContext(
 fs.readFileSync(rulesPath,'utf8')+';globalThis.R={initBoard,genMoves,apply,own,isK,eq};',
 ctx,{filename:'js/core/rules.js'});
const R=ctx.R;

const chessCtx=vm.createContext({});
const chessPath=path.join(__dirname,'..','js','chess','rules.js');
vm.runInContext(
 fs.readFileSync(chessPath,'utf8')+';globalThis.CH=CH;',
 chessCtx,{filename:'js/chess/rules.js'});
const CH=chessCtx.CH;

const SIDES=['w','b'];
const other=s=>s==='w'?'b':'w';
const eqPt=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a[0]===b[0]&&a[1]===b[1];
const ptOk=p=>Array.isArray(p)&&p.length===2&&Number.isInteger(p[0])&&Number.isInteger(p[1])&&p[0]>=0&&p[0]<8&&p[1]>=0&&p[1]<8;

/** Проверяет структуру шашечного хода, пришедшего от клиента. Возвращает копию или null. */
function parseMove(raw){
 if(!raw||typeof raw!=='object')return null;
 if(!ptOk(raw.from)||!Array.isArray(raw.path)||!raw.path.length||!Array.isArray(raw.caps))return null;
 if(raw.path.length>64||raw.caps.length>24)return null;
 if(!raw.path.every(ptOk)||!raw.caps.every(ptOk))return null;
 return {from:raw.from.slice(),path:raw.path.map(p=>p.slice()),caps:raw.caps.map(p=>p.slice()),king:!!raw.king};
}

/** Проверяет структуру шахматного хода: from, to и необязательный prom (q/r/b/n). */
function parseChessMove(raw){
 if(!raw||typeof raw!=='object')return null;
 if(!ptOk(raw.from)||!ptOk(raw.to))return null;
 let prom=null;
 if(raw.prom!==undefined&&raw.prom!==null){
  prom=String(raw.prom).toLowerCase();
  if(!['q','r','b','n'].includes(prom))return null;
 }
 return {from:raw.from.slice(),to:raw.to.slice(),prom};
}

function isChess(room){return room.game==='chess'}
function posOf(room){
 return {board:room.board,turn:room.turn,castling:room.castling,ep:room.ep,half:room.half,full:room.full,rep:room.rep};
}
function setPos(room,s){
 room.board=s.board;room.turn=s.turn;room.castling=s.castling;room.ep=s.ep;
 room.half=s.half;room.full=s.full;room.rep=s.rep;
}
function initChessRoom(room){
 const p=CH.init();
 setPos(room,p);
}
function chessOverText(r){
 if(r.reason==='mate')return `Мат! Победили ${r.winner==='w'?'белые':'чёрные'}!`;
 if(r.reason==='stalemate')return 'Ничья: пат';
 if(r.reason==='fifty')return 'Ничья: 50 ходов без взятий и без хода пешкой';
 if(r.reason==='repetition')return 'Ничья: троекратное повторение позиции';
 if(r.reason==='material')return 'Ничья: недостаточно материала';
 return 'Ничья';
}

/** Ищет ход среди разрешённых правилами. Возвращает канонический ход или null. */
function findMove(room, raw){
 if(isChess(room)){
  const move=parseChessMove(raw);
  if(!move)return null;
  const legal=CH.genMoves(posOf(room));
  for(const m of legal){
   if(!eqPt(m.from,move.from)||!eqPt(m.to,move.to))continue;
   if((m.prom||null)!==(move.prom||null))continue;
   return m;
  }
  return null;
 }
 const move=parseMove(raw);
 if(!move)return null;
 const legal=R.genMoves(room.board,room.turn,room.freeCap,{noKings:room.noKings});
 for(const m of legal){
  if(!eqPt(m.from,move.from)||m.path.length!==move.path.length||m.caps.length!==move.caps.length)continue;
  let ok=true;
  for(let i=0;i<m.path.length&&ok;i++)if(!eqPt(m.path[i],move.path[i]))ok=false;
  for(let i=0;i<m.caps.length&&ok;i++)if(!eqPt(m.caps[i],move.caps[i]))ok=false;
  if(ok)return m;
 }
 return null;
}

function createRoom({code,tokenW=null,gv=false,freeCap=false,fast=false,noKings=false,game='checkers',timer=0,now=Date.now()}){
 const gameType=game==='chess'?'chess':'checkers';
 const timerVal=Number(timer);
 const timerMin=[5,10,20].includes(timerVal)?timerVal:0;
 const timerTotal=timerMin*60*1000;
 const room={
  code,
  game:gameType,
  gv:gameType==='chess'?false:!!gv,
  freeCap:gameType==='chess'?false:!!freeCap, // без обязательного взятия
  fast:gameType==='chess'?false:!!fast,       // быстрая партия: по 8 шашек
  noKings:gameType==='chess'?false:!!noKings, // без дамок
  board:null,
  turn:'w',
  half:0,
  last:null,
  moveNo:0,
  over:null,
  winner:null,
  status:'waiting', // waiting → playing → over
  wins:{w:0,b:0},
  rematch:[],       // стороны, согласившиеся на новую партию
  players:{w:tokenW||null,b:null},
  online:{w:false,b:false},
  createdAt:now,
  updatedAt:now,
  timerMin,timeLeft:{w:timerTotal,b:timerTotal},timerSince:null,
  castling:null,ep:null,full:1,rep:[],
  _clients:new Set() // активные SSE-соединения (использует server.js)
 };
 if(gameType==='chess')initChessRoom(room);
 else room.board=R.initBoard({fast:!!fast});
 return room;
}

/** Второй игрок садится за чёрных. Место одно: повторно занять его нельзя. */
function joinRoom(room,tokenB,now=Date.now()){
 if(!room)return {ok:false,error:'Комната не найдена'};
 if(room.players.b){
  return room.players.b===tokenB
   ? {ok:true,already:true,side:'b'}
   : {ok:false,error:'В комнате уже два игрока'};
 }
 room.players.b=tokenB;
 if(room.status==='waiting'){
  room.status='playing';
  if(room.timerMin>0)room.timerSince=now; // часы идут с момента прихода второго игрока
 }
 room.updatedAt=now;
 return {ok:true,side:'b'};
}

function finishTimeout(room,now){
 const loser=room.turn,win=other(loser);
 room.timeLeft[loser]=0;
 room.winner=win;
 room.over=`${loser==='w'?'Белые':'Чёрные'} просрочили время. Победили ${win==='w'?'белые':'чёрные'}!`;
 room.status='over';
 room.wins[win]++;
 room.rematch=[];
 room.updatedAt=now;
}
/** Проверяет, не вышло ли время у игрока, чей ход; пришло — завершает партию. */
function checkTimeout(room,now=Date.now()){
 if(!room||room.status!=='playing'||!room.timerMin)return false;
 const elapsed=Math.max(0,now-(room.timerSince==null?now:room.timerSince));
 const left=(room.timeLeft[room.turn]||0)-elapsed;
 room.timeLeft[room.turn]=Math.max(0,left);
 room.timerSince=now;
 if(left>0)return false;
 finishTimeout(room,now);
 return true;
}

/** Применяет ход стороны side. Проверяет очередь, правила и завершает партию. */
function makeMove(room,side,rawMove,now=Date.now()){
 if(room.status==='waiting')return {ok:false,error:'Соперник ещё не подключился'};
 if(room.status==='over')return {ok:false,error:'Партия уже окончена'};
 if(side!==room.turn)return {ok:false,error:'Сейчас ход соперника'};
 if(room.timerMin>0&&room.status==='playing'){
  const elapsed=Math.max(0,now-(room.timerSince==null?now:room.timerSince));
  const left=Math.max(0,(room.timeLeft[room.turn]||0)-elapsed);
  room.timeLeft[room.turn]=left;
  room.timerSince=now;
  if(left<=0){finishTimeout(room,now);return {ok:true,finished:true,timeout:true}} // ход после падения флажка не принимаем
 }
 const m=findMove(room,rawMove);
 if(!m)return {ok:false,error:'Так ходить нельзя'};
 let finished=false;
 if(isChess(room)){
  const next=CH.apply(posOf(room),m);
  setPos(room,next);
  room.last=m;
  room.moveNo++;
  const moves=CH.genMoves(posOf(room));
  const res=CH.result(posOf(room),moves);
  if(res.over){
   room.winner=res.winner;
   room.over=chessOverText(res);
   room.status='over';
   if(room.winner)room.wins[room.winner]++;
   room.rematch=[];
   finished=true;
  }
  room.updatedAt=now;
  return {ok:true,move:m,finished};
 }
 const piece=room.board[m.from[0]][m.from[1]];
 room.half=(m.caps.length||!R.isK(piece))?0:room.half+1;
 room.board=R.apply(room.board,m);
 room.last=m;
 room.moveNo++;
 room.turn=other(room.turn);

 const nextMoves=R.genMoves(room.board,room.turn,room.freeCap,{noKings:room.noKings});
 if(!nextMoves.length){
  // в поддавках побеждает тот, кто первым остался без ходов
  room.winner=room.gv?room.turn:other(room.turn);
  room.over=room.gv
   ?`${room.turn==='w'?'Белые':'Чёрные'} победили: первыми остались без хода`
   :`Победили ${room.turn==='w'?'чёрные':'белые'}!`;
  finished=true;
 }else if(room.half>=60){
  room.winner=null;
  room.over='Ничья: 60 ходов без взятий и без хода простой шашкой';
  finished=true;
 }
 if(finished){
  room.status='over';
  if(room.winner)room.wins[room.winner]++;
  room.rematch=[];
 }
 room.updatedAt=now;
 return {ok:true,move:m,finished};
}

function resignRoom(room,side,now=Date.now()){
 if(room.status!=='playing')return {ok:false,error:'Сейчас нельзя сдаться'};
 if(!SIDES.includes(side))return {ok:false,error:'Неизвестная сторона'};
 const winner=other(side);
 room.winner=winner;
 room.over=(side==='w'?'Белые':'Чёрные')+' сдались. Победили '+(side==='w'?'чёрные':'белые')+'!';
 room.status='over';
 room.wins[winner]++;
 room.rematch=[];
 room.updatedAt=now;
 return {ok:true};
}

function resetGame(room,now=Date.now()){
 if(isChess(room))initChessRoom(room);
 else{
  room.board=R.initBoard({fast:room.fast});
  room.turn='w';
  room.half=0;
 }
 room.last=null;
 room.over=null;
 room.winner=null;
 room.status='playing';
 room.rematch=[];
 if(room.timerMin>0){
  const total=room.timerMin*60*1000;
  room.timeLeft={w:total,b:total};
  room.timerSince=now;
 }
 room.moveNo++;
}

/** Предложить новую партию; когда согласились оба — партия начинается, счёт сохраняется. */
function requestRematch(room,side,now=Date.now()){
 if(!SIDES.includes(side))return {ok:false,error:'Неизвестная сторона'};
 if(room.status==='waiting')return {ok:false,error:'Соперник ещё не подключился'};
 if(!room.rematch.includes(side))room.rematch.push(side);
 const both=room.rematch.includes('w')&&room.rematch.includes('b');
 if(both)resetGame(room,now);
 room.updatedAt=now;
 return {ok:true,started:both};
}

function cancelRematch(room,side,now=Date.now()){
 room.rematch=room.rematch.filter(s=>s!==side);
 room.updatedAt=now;
 return {ok:true};
}

/** Состояние для отправки игрокам: без токенов и служебных полей. */
function publicState(room,now=Date.now()){
 const game=room.game==='chess'?'chess':'checkers';
 const st={
  code:room.code,
  game,
  status:room.status,
  board:room.board.map(row=>row.slice()),
  turn:room.turn,
  half:room.half,
  last:room.last,
  moveNo:room.moveNo,
  gv:!!room.gv,
  freeCap:!!room.freeCap,
  fast:!!room.fast,
  noKings:!!room.noKings,
  over:room.over,
  winner:room.winner,
  wins:{w:room.wins.w,b:room.wins.b},
  rematch:room.rematch.slice(),
  online:{w:!!room.online.w,b:!!room.online.b}
 };
 if(room.timerMin>0){
  let left={w:Math.max(0,room.timeLeft.w||0),b:Math.max(0,room.timeLeft.b||0)};
  if(room.status==='playing'&&room.timerSince!=null){
   const elapsed=Math.max(0,now-room.timerSince);
   if(room.turn==='w')left.w=Math.max(0,left.w-elapsed);else left.b=Math.max(0,left.b-elapsed);
  }
  st.timer={min:room.timerMin,left:{w:Math.round(left.w),b:Math.round(left.b)}};
 }else st.timer=null;
 if(game==='chess'){
  st.castling={wK:!!room.castling.wK,wQ:!!room.castling.wQ,bK:!!room.castling.bK,bQ:!!room.castling.bQ};
  st.ep=room.ep?room.ep.slice():null;
  st.full=room.full||1;
 }else{
  st.castling=null;st.ep=null;st.full=1;
 }
 return st;
}

module.exports={
 R,CH,SIDES,other,parseMove,parseChessMove,findMove,checkTimeout,
 createRoom,joinRoom,makeMove,resignRoom,requestRematch,cancelRematch,publicState
};
