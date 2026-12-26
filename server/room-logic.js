/* ===== Логика сетевых комнат (без HTTP и DOM) =====
   Одна комната — одна партия двух игроков: белые и чёрные.
   Правила берутся из того же js/core/rules.js, что и в браузере, поэтому
   сервер не даёт сделать недопустимый ход и сам определяет результат партии. */
'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');

// --- подключаем правила как обычный <script> в отдельном контексте (как в tests/rules.test.js)
const ctx=vm.createContext({});
const rulesPath=path.join(__dirname,'..','js','core','rules.js');
vm.runInContext(
 fs.readFileSync(rulesPath,'utf8')+';globalThis.R={initBoard,genMoves,apply,own,isK,eq};',
 ctx,{filename:'js/core/rules.js'});
const R=ctx.R;

const SIDES=['w','b'];
const other=s=>s==='w'?'b':'w';
const eqPt=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a[0]===b[0]&&a[1]===b[1];

/** Проверяет структуру хода, пришедшего от клиента. Возвращает копию или null. */
function parseMove(raw){
 if(!raw||typeof raw!=='object')return null;
 const pt=p=>Array.isArray(p)&&p.length===2&&Number.isInteger(p[0])&&Number.isInteger(p[1])&&
  p[0]>=0&&p[0]<8&&p[1]>=0&&p[1]<8;
 if(!pt(raw.from)||!Array.isArray(raw.path)||!raw.path.length||!Array.isArray(raw.caps))return null;
 if(raw.path.length>64||raw.caps.length>24)return null;
 if(!raw.path.every(pt)||!raw.caps.every(pt))return null;
 return {from:raw.from.slice(),path:raw.path.map(p=>p.slice()),caps:raw.caps.map(p=>p.slice()),king:!!raw.king};
}

/** Ищет ход среди разрешённых правилами. Возвращает канонический ход или null. */
function findMove(room, raw){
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

function createRoom({code,tokenW=null,gv=false,freeCap=false,fast=false,noKings=false,now=Date.now()}){
 return {
  code,
  gv:!!gv,
  freeCap:!!freeCap, // без обязательного взятия
  fast:!!fast,       // быстрая партия: по 8 шашек
  noKings:!!noKings, // без дамок
  board:R.initBoard({fast:!!fast}),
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
  _clients:new Set() // активные SSE-соединения (использует server.js)
 };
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
 if(room.status==='waiting')room.status='playing';
 room.updatedAt=now;
 return {ok:true,side:'b'};
}

/** Применяет ход стороны side. Проверяет очередь, правила и завершает партию. */
function makeMove(room,side,rawMove,now=Date.now()){
 if(room.status==='waiting')return {ok:false,error:'Соперник ещё не подключился'};
 if(room.status==='over')return {ok:false,error:'Партия уже окончена'};
 if(side!==room.turn)return {ok:false,error:'Сейчас ход соперника'};
 const m=findMove(room,rawMove);
 if(!m)return {ok:false,error:'Так ходить нельзя'};
 const piece=room.board[m.from[0]][m.from[1]];
 room.half=(m.caps.length||!R.isK(piece))?0:room.half+1;
 room.board=R.apply(room.board,m);
 room.last=m;
 room.moveNo++;
 room.turn=other(room.turn);

 const nextMoves=R.genMoves(room.board,room.turn,room.freeCap,{noKings:room.noKings});
 let finished=false;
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

function resetGame(room){
 room.board=R.initBoard({fast:room.fast});
 room.turn='w';
 room.half=0;
 room.last=null;
 room.over=null;
 room.winner=null;
 room.status='playing';
 room.rematch=[];
 room.moveNo++;
}

/** Предложить новую партию; когда согласились оба — партия начинается, счёт сохраняется. */
function requestRematch(room,side,now=Date.now()){
 if(!SIDES.includes(side))return {ok:false,error:'Неизвестная сторона'};
 if(room.status==='waiting')return {ok:false,error:'Соперник ещё не подключился'};
 if(!room.rematch.includes(side))room.rematch.push(side);
 const both=room.rematch.includes('w')&&room.rematch.includes('b');
 if(both)resetGame(room);
 room.updatedAt=now;
 return {ok:true,started:both};
}

function cancelRematch(room,side,now=Date.now()){
 room.rematch=room.rematch.filter(s=>s!==side);
 room.updatedAt=now;
 return {ok:true};
}

/** Состояние для отправки игрокам: без токенов и служебных полей. */
function publicState(room){
 return {
  code:room.code,
  status:room.status,
  board:room.board.map(row=>row.slice()),
  turn:room.turn,
  half:room.half,
  last:room.last,
  moveNo:room.moveNo,
  gv:room.gv,
  freeCap:!!room.freeCap,
  fast:!!room.fast,
  noKings:!!room.noKings,
  over:room.over,
  winner:room.winner,
  wins:{w:room.wins.w,b:room.wins.b},
  rematch:room.rematch.slice(),
  online:{w:!!room.online.w,b:!!room.online.b}
 };
}

module.exports={
 R,SIDES,other,parseMove,findMove,
 createRoom,joinRoom,makeMove,resignRoom,requestRematch,cancelRematch,publicState
};
