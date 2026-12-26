/* ===== Контроллер партии: состояние и ход игры ===== */
let gid=0,animUntil=0,board,turn,half,last,moves,sel,over,winner,busy,human,match=null,gv=false,chain=null,freeCap=false,fastGame=false,noKings=false;
// chain — незавершённая серия взятий: {from,pos,path,caps,piece}; доска меняется только в конце серии
// Доска всегда в одной ориентации: белые внизу, чёрные сверху — и за белых, и за чёрных, и в сети.
const $=id=>document.getElementById(id);
const botMode=()=>human!==null&&$('mode').value!=='net'; // бот-режимы: bot и tour (не сеть)
const botSide=()=>human==='w'?'b':'w';
const SAVE='checkers.save'; // ключ сохранённой партии в localStorage
function start(keep=true){
 gid++;turn='w';half=0;last=null;sel=null;over=null;winner=null;busy=false;animUntil=0;chain=null;
 hideOver();
 const mode=$('mode').value;
 human=(mode==='bot'||mode==='tour')?$('side').value:null;
 gv=$('give').checked; // поддавки: побеждает тот, кто первым не сможет ходить
 freeCap=$('freecap').checked; // без обязательного взятия
 fastGame=$('fast').checked;   // быстрая партия: по 8 шашек
 noKings=$('nokings').checked; // без дамок
 board=initBoard({fast:fastGame});
 if(match&&match.done)match={target:match.target,me:0,bot:0,done:false}; // новый турнир после завершённого
 moves=genMoves(board,turn,freeCap,{noKings});render();
 if(keep)saveGame(); // при загрузке страницы (keep=false) сохранение не трогаем
 if(botMode()&&turn!==human)botGo(0)}
const cands=()=>moves.filter(m=>sel&&eq(m.from,sel));
function saveGame(){ // партия пишется в localStorage после каждого хода
 if(typeof net!=='undefined'&&net.on)return; // сетевую партию хранит сервер
 try{
  if(over){localStorage.removeItem(SAVE);return} // партия кончилась — сохранение не нужно
  localStorage.setItem(SAVE,JSON.stringify({board,turn,half,last,gv,match,
   mode:$('mode').value,lvl:$('lvl').value,side:human,
   freeCap,fast:fastGame,noKings}))
 }catch(e){}}
function restore(){ // «продолжить партию»: читаем сохранение и проверяем его
 let s=null;
 try{s=JSON.parse(localStorage.getItem(SAVE))}catch(e){}
 const cell=p=>p===null||p==='w'||p==='W'||p==='b'||p==='B';
 if(!s||!Array.isArray(s.board)||s.board.length!==8||!(s.turn==='w'||s.turn==='b'))return false;
 for(const row of s.board){
  if(!Array.isArray(row)||row.length!==8)return false;
  for(const p of row)if(!cell(p))return false}
 if(!(s.mode==='bot'||s.mode==='tour'||s.mode==='friend'))return false;
 gid++;busy=false;animUntil=0;sel=null;over=null;winner=null;
 chain=null;hideOver();
 board=s.board;turn=s.turn;half=s.half||0;last=s.last||null;gv=!!s.gv;match=s.match||null;
 freeCap=!!s.freeCap;fastGame=!!s.fast;noKings=!!s.noKings; // условия сохранённой партии
 $('mode').value=s.mode;$('lvl').value=s.lvl||'4';
 $('give').checked=!!s.gv;$('freecap').checked=freeCap;$('fast').checked=fastGame;$('nokings').checked=noKings;
 $('side').value=s.side||'w';
 human=(s.mode==='bot'||s.mode==='tour')?(s.side||'w'):null;
 moves=genMoves(board,turn,freeCap,{noKings});
 if(!moves.length){localStorage.removeItem(SAVE);return false} // в сохранении нет ходов — считаем его испорченным
 document.querySelectorAll('[data-side]').forEach(x=>{
  const on=x.dataset.side===($('side').value);x.classList.toggle('active',on);x.setAttribute('aria-pressed',String(on))});
 document.querySelectorAll('[data-lvl]').forEach(x=>{
  const on=x.dataset.lvl===($('lvl').value);x.classList.toggle('active',on);x.setAttribute('aria-pressed',String(on))});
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
   h.unshift({target:match.target,me:match.me,bot:match.bot,when:new Date().toLocaleDateString('ru')});
   localStorage.setItem('tournaments',JSON.stringify(h.slice(0,10)));
  }catch(e){}}}
function botGo(delay){ // ход бота
 busy=true;status();
 const g=gid;
 setTimeout(()=>{if(g!==gid)return;
  const bm=bestMove(board,+$('lvl').value,botSide(),false,gv,{noKings,noForce:freeCap});
  busy=false;doMove(bm)},delay)}
function doMove(m){
 if(typeof net!=='undefined'&&net.on){netSendMove(m);return} // в сети ход сначала проверяет сервер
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
 render();const ad=animateMove(m,prev)||0;animUntil=Date.now()+ad;
 saveGame();
 if(over){const g=gid;setTimeout(()=>{if(g===gid&&over)showOver()},ad+150)} // уведомление после анимации последнего хода
 if(!over&&botMode()&&turn!==human)botGo(250+ad)}

/* ===== Пошаговая серия взятий =====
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
 gid++;busy=false; // отменяем ход бота, если он как раз думал
 const loser=botMode()?human:turn;
 winner=loser==='w'?'b':'w';
 if(botMode())scoreUp(winner); // сдача в турнире тоже идёт в счёт
 over=(loser==='w'?'Белые':'Чёрные')+' сдались. Победили '+(loser==='w'?'чёрные':'белые')+'!';
 sel=null;chain=null;saveGame();render();showOver()}
