/* ===== Контроллер партии: состояние и ход игры ===== */
let gid=0,animUntil=0,board,turn,half,last,moves,sel,over,winner,busy,human,match=null,gv=false,chain=null,freeCap=false,fastGame=false,noKings=false;
let gameType='checkers'; // 'checkers' | 'chess'
let castling={wK:true,wQ:true,bK:true,bQ:true},ep=null,rep=[],chessFull=1;
let clockMin=0,clockLeft={w:0,b:0},clockSince=0,clockTick=null; // локальные часы (5/10/20 минут на сторону)
// chain — незавершённая серия взятий в шашках: {from,pos,path,caps,piece}; доска меняется только в конце серии
// Доска всегда в одной ориентации: белые внизу, чёрные сверху — и за белых, и за чёрных, и в сети.
const $=id=>document.getElementById(id);
const isChess=()=>gameType==='chess';
function chessPos(){
 return {board,turn,castling:{wK:!!castling.wK,wQ:!!castling.wQ,bK:!!castling.bK,bQ:!!castling.bQ},
  ep:ep?ep.slice():null,half:half||0,full:chessFull||1,rep:Array.isArray(rep)?rep.slice():[]};
}
function positionMoves(){
 return isChess()?CH.genMoves(chessPos()):genMoves(board,turn,freeCap,{noKings});
}
function chessOverText(r){
 if(r.reason==='mate')return `Мат! Победили ${r.winner==='w'?'белые':'чёрные'}!`;
 if(r.reason==='stalemate')return 'Ничья: пат';
 if(r.reason==='fifty')return 'Ничья: 50 ходов без взятий и без хода пешкой';
 if(r.reason==='repetition')return 'Ничья: троекратное повторение позиции';
 if(r.reason==='material')return 'Ничья: недостаточно материала';
 return 'Ничья';
}
/* ===== Часы партии (локальный режим) ===== */
function clockInit(minutes){
 const m=[5,10,20].includes(Number(minutes))?Number(minutes):0;
 clockMin=m;
 const total=m*60*1000;
 clockLeft={w:total,b:total};
 clockSince=Date.now();
 if(m>0)startClockTick();else stopClockTick();
}
function stopClockTick(){if(clockTick){clearInterval(clockTick);clockTick=null}}
function startClockTick(){
 stopClockTick();
 if(clockMin<=0)return;
 clockTick=setInterval(clockCheck,200);
}
function clockForLocal(side){
 if(!clockMin)return 0;
 let ms=clockLeft[side]||0;
 if(!over&&side===turn){const el=Date.now()-clockSince;if(el>0)ms-=el}
 return Math.max(0,ms);
}
function clockConsumeTurn(){ // списывает время хода перед локальным ходом; false — время вышло
 if(!clockMin||over)return true;
 if(typeof net!=='undefined'&&net.on)return true;
 const now=Date.now();
 const el=Math.max(0,now-clockSince);
 clockLeft[turn]=Math.max(0,(clockLeft[turn]||0)-el);
 clockSince=now;
 if(clockLeft[turn]<=0){localTimeout(turn);return false}
 return true;
}
function clockRestartTurn(){
 if(!clockMin)return;
 clockSince=Date.now();
 if(!over)startClockTick();
}
function clockPause(){ // пауза при уходе в меню — сохраняем остаток текущему игроку
 if(!clockMin||over)return;
 if(typeof net!=='undefined'&&net.on)return;
 const now=Date.now();
 const el=Math.max(0,now-clockSince);
 clockLeft[turn]=Math.max(0,(clockLeft[turn]||0)-el);
 clockSince=now;
 stopClockTick();
}
function clockCheck(){
 if(typeof net!=='undefined'&&net.on)return;
 if(!clockMin||over)return;
 if(!$('game')||$('game').hidden)return;
 const now=Date.now();
 const el=Math.max(0,now-clockSince);
 const left=(clockLeft[turn]||0)-el;
 if(left<=0){clockLeft[turn]=0;clockSince=now;localTimeout(turn);return}
 if(typeof updateClocks==='function')updateClocks();
}
function localTimeout(side){
 if(over)return;
 gid++;busy=false;animUntil=0;chain=null;sel=null;
 if(typeof hidePromo==='function')hidePromo();
 stopClockTick();
 const win=side==='w'?'b':'w';
 clockLeft[side]=0;
 winner=win;
 over=`${side==='w'?'Белые':'Чёрные'} просрочили время. Победили ${win==='w'?'белые':'чёрные'}!`;
 if(botMode())scoreUp(win);
 saveGame();render();showOver();
}
const botMode=()=>human!==null&&$('mode').value!=='net'; // бот-режимы: bot и tour (не сеть)
const botSide=()=>human==='w'?'b':'w';
const SAVE='checkers.save'; // ключ сохранённой партии в localStorage (поддерживает шашки и шахматы)
function start(keep=true){
 gid++;turn='w';half=0;last=null;sel=null;over=null;winner=null;busy=false;animUntil=0;chain=null;
 hideOver();if(typeof hidePromo==='function')hidePromo();
 const mode=$('mode').value;
 human=(mode==='bot'||mode==='tour')?$('side').value:null;
 if(isChess()){
  gv=false;freeCap=false;fastGame=false;noKings=false;
  const p=CH.init();
  board=p.board;turn=p.turn;half=p.half;castling=p.castling;ep=p.ep;rep=p.rep;chessFull=p.full;
 }else{
  gv=$('give').checked; // поддавки: побеждает тот, кто первым не сможет ходить
  freeCap=$('freecap').checked; // без обязательного взятия
  fastGame=$('fast').checked;   // быстрая партия: по 8 шашек
  noKings=$('nokings').checked; // без дамок
  board=initBoard({fast:fastGame});
 }
 if(match&&match.done)match={target:match.target,me:0,bot:0,done:false}; // новый турнир после завершённого
 clockInit(Number($('timer').value));
 moves=positionMoves();render();
 if(keep)saveGame(); // при загрузке страницы (keep=false) сохранение не трогаем
 if(botMode()&&turn!==human)botGo(0)}
const cands=()=>moves.filter(m=>sel&&eq(m.from,sel));
function saveGame(){ // партия пишется в localStorage после каждого хода
 if(typeof net!=='undefined'&&net.on)return; // сетевую партию хранит сервер
 try{
  if(over){localStorage.removeItem(SAVE);return} // партия кончилась — сохранение не нужно
  const data={game:gameType,board,turn,half,last,gv,match,
   mode:$('mode').value,lvl:$('lvl').value,side:human,
   timer:clockMin,timeLeft:{w:Math.round(clockLeft.w||0),b:Math.round(clockLeft.b||0)},
   freeCap,fast:fastGame,noKings};
  if(isChess()){data.gv=false;data.freeCap=false;data.fast=false;data.noKings=false;
   data.castling={wK:!!castling.wK,wQ:!!castling.wQ,bK:!!castling.bK,bQ:!!castling.bQ};
   data.ep=ep?ep.slice():null;data.rep=rep;data.full=chessFull}
  localStorage.setItem(SAVE,JSON.stringify(data))
 }catch(e){}}
function restore(){ // «продолжить партию»: читаем сохранение и проверяем его
 let s=null;
 try{s=JSON.parse(localStorage.getItem(SAVE))}catch(e){}
 if(!s||!Array.isArray(s.board)||s.board.length!==8||!(s.turn==='w'||s.turn==='b'))return false;
 const gm=s.game==='chess'?'chess':'checkers';
 const cell=gm==='chess'
  ?(p=>p===null||'pnbrqkPNBRQK'.includes(p))
  :(p=>p===null||p==='w'||p==='W'||p==='b'||p==='B');
 for(const row of s.board){
  if(!Array.isArray(row)||row.length!==8)return false;
  for(const p of row)if(!cell(p))return false}
 if(gm==='chess'){
  let wk=false,bk=false;
  for(const row of s.board)for(const p of row){if(p==='K')wk=true;if(p==='k')bk=true}
  if(!wk||!bk)return false;
  if(s.half!==undefined&&(!Number.isFinite(s.half)||s.half<0))return false;
  if(s.ep!==null&&s.ep!==undefined&&(!Array.isArray(s.ep)||s.ep.length!==2||
   !Number.isInteger(s.ep[0])||!Number.isInteger(s.ep[1])||s.ep[0]<0||s.ep[0]>7||s.ep[1]<0||s.ep[1]>7))return false;
 }
 if(!(s.mode==='bot'||s.mode==='tour'||s.mode==='friend'))return false;
 const savedTimer=[5,10,20].includes(Number(s.timer))?Number(s.timer):0;
 const timerTotal=savedTimer*60*1000;
 const clampTime=v=>{const n=Number(v);return Number.isFinite(n)?Math.max(0,Math.min(timerTotal,n)):timerTotal};
 if(typeof setGameType==='function')setGameType(gm); // обновляем меню, правила и заголовок под игру
 gid++;busy=false;animUntil=0;sel=null;over=null;winner=null;
 chain=null;hideOver();if(typeof hidePromo==='function')hidePromo();
 board=s.board;turn=s.turn;half=s.half||0;last=s.last||null;
 if(gm==='chess'){
  gv=false;freeCap=false;fastGame=false;noKings=false;match=s.match||null;
  castling={wK:!!(s.castling&&s.castling.wK),wQ:!!(s.castling&&s.castling.wQ),
   bK:!!(s.castling&&s.castling.bK),bQ:!!(s.castling&&s.castling.bQ)};
  ep=Array.isArray(s.ep)?s.ep.slice():null;
  rep=Array.isArray(s.rep)?s.rep.slice():[CH.key(chessPos())];
  chessFull=s.full||1;
 }else{
  gv=!!s.gv;match=s.match||null;
  freeCap=!!s.freeCap;fastGame=!!s.fast;noKings=!!s.noKings; // условия сохранённой партии
 }
 $('mode').value=s.mode;$('lvl').value=s.lvl||'4';
 if(!isChess()){
  $('give').checked=!!s.gv;$('freecap').checked=freeCap;$('fast').checked=fastGame;$('nokings').checked=noKings;
 }
 $('side').value=s.side||'w';
 human=(s.mode==='bot'||s.mode==='tour')?(s.side||'w'):null;
 moves=positionMoves();
 if(!moves.length){localStorage.removeItem(SAVE);return false} // в сохранении нет ходов — считаем его испорченным
 document.querySelectorAll('[data-side]').forEach(x=>{
  const on=x.dataset.side===($('side').value);x.classList.toggle('active',on);x.setAttribute('aria-pressed',String(on))});
 document.querySelectorAll('[data-lvl]').forEach(x=>{
  const on=x.dataset.lvl===($('lvl').value);x.classList.toggle('active',on);x.setAttribute('aria-pressed',String(on))});
 clockMin=savedTimer;
 clockLeft=savedTimer?{w:clampTime(s.timeLeft&&s.timeLeft.w),b:clampTime(s.timeLeft&&s.timeLeft.b)}:{w:0,b:0};
 clockSince=Date.now();
 if(typeof setTimerChoice==='function')setTimerChoice(clockMin);
 if(clockMin>0)startClockTick();else stopClockTick();
 show(true);render();
 if(botMode()&&turn!==human)botGo(400); // сохранение могло остаться на ходе бота
 return true}
function scoreUp(w){ // очко турнира
 if(!match||!w)return;
 match[w===human?'me':'bot']++;
 if(match[w===human?'me':'bot']>=match.target){
  match.done=true;
  try{ // история завершённых турниров для раздела «Турниры»
   const h=JSON.parse(localStorage.getItem('tournaments')||'[]');
   h.unshift({target:match.target,me:match.me,bot:match.bot,when:new Date().toLocaleDateString('ru'),g:gameType});
   localStorage.setItem('tournaments',JSON.stringify(h.slice(0,10)));
  }catch(e){}}}
function botGo(delay){ // ход бота
 busy=true;status();
 const g=gid;
 setTimeout(()=>{if(g!==gid)return;
  let bm;
  if(isChess())bm=CHAI.bestMove(chessPos(),+$('lvl').value);
  else bm=bestMove(board,+$('lvl').value,botSide(),false,gv,{noKings,noForce:freeCap});
  if(g!==gid)return;
  busy=false;
  if(!bm){status();return}
  doMove(bm)},delay)}
function doMove(m){
 if(typeof net!=='undefined'&&net.on){netSendMove(m);return} // в сети ход сначала проверяет сервер
 if(isChess()){doChessMove(m);return}
 if(!clockConsumeTurn())return;
 const p=board[m.from[0]][m.from[1]];
 const prev=board;
 half=(m.caps.length||!isK(p))?0:half+1;
 board=apply(board,m);last=m;turn=turn==='w'?'b':'w';sel=null;
 moves=genMoves(board,turn,freeCap,{noKings});
 if(!moves.length){
  winner=gv?turn:(turn==='w'?'b':'w'); // поддавки: без ходов — это победа
  // поддавки: без ходов остаётся сам победитель — он и есть победитель
  over=gv
   ?`${turn==='w'?'Белые':'Чёрные'} победили: первыми остались без хода`
   :`Победили ${turn==='w'?'чёрные':'белые'}!`;
  scoreUp(winner)}
 else if(half>=60){winner=null;over='Ничья: 60 ходов без взятий и без хода простой шашкой'}
 if(over)stopClockTick();else clockRestartTurn();
 render();const ad=animateMove(m,prev)||0;animUntil=Date.now()+ad;
 saveGame();
 if(over){const g=gid;setTimeout(()=>{if(g===gid&&over)showOver()},ad+150)} // уведомление после анимации последнего хода
 if(!over&&botMode()&&turn!==human)botGo(250+ad)}

function doChessMove(m){
 if(!clockConsumeTurn())return;
 const prev=board;
 const before=chessPos();
 const mv=CH.normalize(before,m);
 const ns=CH.apply(before,mv);
 board=ns.board;turn=ns.turn;half=ns.half;castling=ns.castling;ep=ns.ep;rep=ns.rep;
 chessFull=ns.full;last=mv;sel=null;
 moves=CH.genMoves(chessPos());
 const res=CH.result(chessPos(),moves);
 if(res.over){
  winner=res.winner;over=chessOverText(res);
  if(winner)scoreUp(winner);
 }else{winner=null;over=null}
 if(over)stopClockTick();else clockRestartTurn();
 render();const ad=animateMove(last,prev)||0;animUntil=Date.now()+ad;
 saveGame();
 if(over){const g=gid;setTimeout(()=>{if(g===gid&&over)showOver()},ad+150)}
 if(!over&&botMode()&&turn!==human)botGo(250+ad)}

/* ===== Пошаговая серия взятий в шашках =====
   Игрок бьёт по одному прыжку за клик и сам выбирает ветку на развилке.
   Побитые шашки до конца хода остаются «призраками» и продолжают держать клетки
   (турецкий удар), но бить их второй раз нельзя. */
function promoteChain(){ // простая, достигшая дамочного ряда, превращается и бьёт дальше как дамка
 if(noKings)return; // условие «без дамок»: превращения нет
 const s=own(chain.piece),lr=lastRow(s);
 if(!isK(chain.piece)&&chain.pos[0]===lr)chain.piece=chain.piece.toUpperCase()}
function chainNext(){ // возможные следующие прыжки серии
 if(!chain)return[];
 const bb=board.map(x=>x.slice());bb[chain.from[0]][chain.from[1]]=null; // шашка уже улетела с исходного поля
 const out=[];
 caps(bb,chain.pos[0],chain.pos[1],chain.piece,chain.caps,[],out,own(chain.piece),{noKings});
 const res=[];
 for(const m of out){ // первые прыжки последовательностей и есть варианты продолжения
  const to=m.path[0],victim=m.caps[chain.caps.length];
  if(victim&&!res.some(x=>eq(x.to,to)))res.push({to:[to[0],to[1]],victim:[victim[0],victim[1]]})}
 return res}
function finishChain(){ // серия закончена: применяем её целиком
 const fin={from:chain.from,path:chain.path,caps:chain.caps,king:isK(chain.piece)};
 chain=null;sel=null;doMove(fin)}
function chainStep(nx){ // один прыжок серии
 const prevPos=chain.pos.slice();
 chain.path.push(nx.to);chain.caps.push(nx.victim);chain.pos=nx.to;
 promoteChain();
 animUntil=Date.now()+260;
 if(chainNext().length){sel=chain.pos.slice();render();animateChain(prevPos);return}
 finishChain()}

function onSquare(dr,c){
 if(typeof net!=='undefined'&&net.on){ // в сети ходит только своя сторона и только в своей партии
  if(net.sending||!net.state||net.state.status!=='playing'||turn!==net.side)return}
 if(over||busy||Date.now()<animUntil)return;
 if(typeof promoMoves!=='undefined'&&promoMoves)return;
 if(isChess()){
  const rc=[dr,c];
  if(sel){
   const nx=cands().filter(m=>eq(m.to,rc));
   if(nx.length){
    if(nx.some(m=>m.prom)){showPromo(nx);return}
    doMove(nx[0]);return;
   }
  }
  const p=board[dr][c];
  sel=(p&&CH.own(p)===turn&&moves.some(m=>eq(m.from,rc)))?rc:null;
  render();return;
 }
 const rc=[dr,c],r=dr,cc=c; // доска всегда в одной ориентации: клетка экрана совпадает с клеткой доски
 if(chain){ // идёт серия взятий
  const nx=chainNext().filter(m=>eq(m.to,rc));
  if(nx.length){chainStep(nx[0]);return}
  chain=null;sel=null; // клик мимо полей боя: серия не применена, отменяем
 }
 if(sel){
  const nx=cands().filter(m=>eq(m.path[0],rc));
  if(nx.length){
   const m=nx[0];
   if(!m.caps.length){doMove(m);return} // простой ход — целиком
   // начало серии: первый прыжок; дальше — по одному полю за клик
   chain={from:m.from.slice(),pos:m.path[0].slice(),path:[m.path[0].slice()],caps:[m.caps[0].slice()],piece:board[m.from[0]][m.from[1]]};
   promoteChain();
   if(chainNext().length){sel=chain.pos.slice();render();animateChain(m.from);return}
   finishChain();return}
 }
 const p=board[r][cc];
 sel=(p&&own(p)===turn&&moves.some(m=>eq(m.from,rc)))?rc:null; // нажали не на ход: отмена и новый выбор
 render()}

function resign(){
 if(over)return;
 if(typeof net!=='undefined'&&net.on){netResign();return} // в сети сдачу фиксирует сервер
 gid++;busy=false;animUntil=0; // отменяем ход бота, если он как раз думал
 stopClockTick();
 if(typeof hidePromo==='function')hidePromo();
 const loser=botMode()?human:turn;
 winner=loser==='w'?'b':'w';
 if(botMode())scoreUp(winner); // сдача в турнире тоже идёт в счёт
 over=(loser==='w'?'Белые':'Чёрные')+' сдались. Победили '+(loser==='w'?'чёрные':'белые')+'!';
 sel=null;chain=null;saveGame();render();showOver()}
