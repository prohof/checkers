/* ===== Интерфейс: отрисовка, клики, меню ===== */
let promoMoves=null;
function chessGlyph(p){return {k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'}[p.toLowerCase()]}
function pieceHtml(p){
 if(isChess())return `<span class="p ch ${CH.own(p)}">${chessGlyph(p)}</span>`;
 return `<span class="p ${own(p)}${isK(p)?' k':''}">${isK(p)?'♛':''}</span>`;
}
function render(){
 let targets,must=[],checkSq=null;
 if(isChess()){
  targets=sel?cands().map(m=>m.to):[];
  if(!over&&board&&turn&&CH.inCheck(chessPos()))checkSq=CH.findKing(board,turn);
 }else{
  if(chain){ // идёт серия взятий: показываем шашку на новом поле, побитые — призраками
   targets=chainNext().map(m=>m.to)
  }else{
   targets=cands().map(m=>m.path[0]);
   must=!freeCap&&!busy&&!over&&moves.length&&moves[0].caps.length&&(!human||turn===human)?moves.map(m=>m.from):[]
  }
 }
 let h='';
 for(let dr=0;dr<8;dr++)for(let c=0;c<8;c++){
  const r=dr,bc=c;let p=board[r][bc];const cl=['sq'];
  if(!isChess()&&chain){ // шашка стоит на pos; если серия вернула её на старт — показываем на стартовом поле
   if(eq(chain.pos,[r,bc]))p=chain.piece;
   else if(eq(chain.from,[r,bc]))p=null;
   else if(chain.caps.some(x=>eq(x,[r,bc])))cl.push('dead')}
  if((r+bc)%2)cl.push('d');
  if(sel&&eq(sel,[r,bc]))cl.push('sel');
  if(!sel&&must.some(s=>eq(s,[r,bc])))cl.push('must');
  const lastHit=last&&(eq(last.from,[r,bc])||(isChess()?(last.to&&eq(last.to,[r,bc])):(last.path&&eq(last.path[last.path.length-1],[r,bc]))));
  if(lastHit)cl.push('last');
  if(targets.some(t=>eq(t,[r,bc]))){
   cl.push('go');
   if(isChess()&&board[r][bc])cl.push('cap');
  }
  if(checkSq&&eq(checkSq,[r,bc]))cl.push('check');
  h+=`<button class="${cl.join(' ')}" data-r="${dr}" data-c="${c}" aria-label="Поле ${'abcdefgh'[bc]}${8-r}">${p?pieceHtml(p):''}</button>`}
 $('board').innerHTML=h;
 $('ranks').innerHTML=[0,1,2,3,4,5,6,7].map(dr=>`<span>${8-dr}</span>`).join('');
 $('files').innerHTML=[0,1,2,3,4,5,6,7].map(c=>`<span>${'abcdefgh'[c]}</span>`).join('');
 status();updateEval();updateClocks()}
function status(){
 const netOn=typeof net!=='undefined'&&net.on; // net объявлен в js/net/net.js через var
 if(isChess()){statusChess(netOn);return}
 const n=s=>board.flat().filter(p=>own(p)===s).length;
 if(netOn&&net.state){
  const st=net.state,opp=net.side==='w'?'b':'w';
  const my=net.side==='w'?'за белых':'за чёрных';
  $('resign').disabled=!!over||st.status!=='playing';
  $('resign').textContent=+$('resign').dataset.ask===gid?'Точно сдаться?':'Сдаться';
  let s;
  if(st.status==='waiting')s=`Ожидание второго игрока · код комнаты ${st.code}`;
  else if(over)s=over;
  else if(net.sending)s='Отправка хода…';
  else{
   s=turn===net.side?'Ваш ход':'Ход соперника';
   if(!st.online[opp])s+=' · соперник не в сети, ждём…';
   s+=` · белых ${n('w')}, чёрных ${n('b')}`;
   if(!freeCap&&turn===net.side&&moves.length&&moves[0].caps.length)s+=' · нужно бить!';
   if(st.rematch.includes(opp)&&!st.rematch.includes(net.side))s+=' · соперник предлагает новую партию';
   else if(st.rematch.includes(net.side))s+=' · ждём согласия соперника на новую партию';
  }
  $('score').textContent=`Белые ${st.wins.w} : ${st.wins.b} Чёрные · вы играете ${my}`;
  if(st.status==='waiting'){ // код комнаты — моноширинный, чтобы буквы и цифры были на одном уровне
   const code=String(st.code||'').replace(/[^A-Z0-9]/g,'');
   $('status').innerHTML=`Ожидание второго игрока · код комнаты <span class="roomcode">${code}</span>`;
  }else $('status').textContent=s;
  netRenderControls();
  return}
 $('resign').disabled=!!over;$('resign').textContent=+$('resign').dataset.ask===gid?'Точно сдаться?':'Сдаться';
 let s=over?over:(chain?'Продолжайте бой той же шашкой: выберите следующее поле взятия':(busy?'Бот думает…':`${human?(turn===human?'Ваш ход':'Ход бота'):`Ход ${turn==='w'?'белых':'чёрных'}`} · белых ${n('w')}, чёрных ${n('b')}`+(!freeCap&&(!human||turn===human)&&moves.length&&moves[0].caps.length?' · нужно бить!':'')));
 $('score').textContent=match?`Вы ${match.me} : ${match.bot} бот · до ${match.target} побед`+(match.done?(match.me>match.bot?' — вы выиграли турнир!':' — бот выиграл турнир!'):''):'';
 $('status').textContent=s;
 $('new').textContent='Новая игра';$('new').disabled=false;$('overnew').textContent='Новая игра'}
function statusChess(netOn){
 const chk=!!board&&!!turn&&CH.inCheck(chessPos());
 if(netOn&&net.state){
  const st=net.state,opp=net.side==='w'?'b':'w';
  const my=net.side==='w'?'за белых':'за чёрных';
  $('resign').disabled=!!over||st.status!=='playing';
  $('resign').textContent=+$('resign').dataset.ask===gid?'Точно сдаться?':'Сдаться';
  let s;
  if(st.status==='waiting')s=`Ожидание второго игрока · код комнаты ${st.code}`;
  else if(over)s=over;
  else if(net.sending)s='Отправка хода…';
  else{
   s=turn===net.side?'Ваш ход':'Ход соперника';
   if(!st.online[opp])s+=' · соперник не в сети, ждём…';
   if(chk)s+=' · шах!';
   if(st.rematch.includes(opp)&&!st.rematch.includes(net.side))s+=' · соперник предлагает новую партию';
   else if(st.rematch.includes(net.side))s+=' · ждём согласия соперника на новую партию';
  }
  $('score').textContent=`Белые ${st.wins.w} : ${st.wins.b} Чёрные · вы играете ${my}`;
  if(st.status==='waiting'){
   const code=String(st.code||'').replace(/[^A-Z0-9]/g,'');
   $('status').innerHTML=`Ожидание второго игрока · код комнаты <span class="roomcode">${code}</span>`;
  }else $('status').textContent=s;
  netRenderControls();
  return}
 $('resign').disabled=!!over;$('resign').textContent=+$('resign').dataset.ask===gid?'Точно сдаться?':'Сдаться';
 let s=over?over:(busy?'Бот думает…':`${human?(turn===human?'Ваш ход':'Ход бота'):`Ход ${turn==='w'?'белых':'чёрных'}`}${chk?' · шах!':''}`);
 $('score').textContent=match?`Вы ${match.me} : ${match.bot} бот · до ${match.target} побед`+(match.done?(match.me>match.bot?' — вы выиграли турнир!':' — бот выиграл турнир!'):''):'';
 $('status').textContent=s;
 $('new').textContent='Новая игра';$('new').disabled=false;$('overnew').textContent='Новая игра'}
function updateEval(){ // шкала оценки позиции сбоку от доски (как на chess.com), только для шахмат
 const box=$('evalbox'),fill=$('evalfill'),score=$('evalscore'),bar=$('evalbar');
 if(!box||!fill||!score)return;
 if(!isChess()||!board){box.hidden=true;return}
 box.hidden=false;
 const raw=(typeof CHAI!=='undefined')?CHAI.evaluateWhite(chessPos())/100:0;
 let pct=50,label='0.0';
 const mateOver=!!over&&/^Мат/.test(over)&&!!winner;
 if(mateOver){
  pct=winner==='w'?100:0;
  label=winner==='w'?'+M':'-M';
 }else if(over&&winner===null){
  pct=50;label='0.0';
 }else{
  let pawns=Number.isFinite(raw)?raw:0;
  if(Math.abs(pawns)<0.05)pawns=0;
  label=(pawns>0?'+':'')+pawns.toFixed(1);
  pct=50+50*Math.tanh(pawns/4);
  pct=Math.max(2,Math.min(98,pct));
 }
 fill.style.height=pct.toFixed(2)+'%';
 score.textContent=label;
 if(bar)bar.setAttribute('aria-label','Оценка позиции: '+label);
}
function clockText(ms){
 const total=Math.max(0,Math.ceil(ms/1000));
 const m=Math.floor(total/60),s=total%60;
 return String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');
}
function updateClocks(){ // часы партии: локальные или сетевые (остаток с учётом времени с последнего состояния)
 const row=$('clocks');
 if(!row)return;
 const netOn=typeof net!=='undefined'&&net.on;
 let min=0,left=null,activeTurn=null;
 if(netOn&&net.state&&net.state.timer&&net.state.timer.min){
  const st=net.state;
  min=st.timer.min;
  const age=(st.status==='playing'&&!over)?Math.max(0,Date.now()-(net.timerAt||Date.now())):0;
  left={
   w:Math.max(0,st.timer.left.w-(turn==='w'?age:0)),
   b:Math.max(0,st.timer.left.b-(turn==='b'?age:0))
  };
  activeTurn=(st.status==='playing'&&!over)?turn:null;
 }else if(!netOn&&typeof clockMin!=='undefined'&&clockMin>0){
  min=clockMin;
  left={w:clockForLocal('w'),b:clockForLocal('b')};
  activeTurn=!over?turn:null;
 }
 if(!min||!left){row.hidden=true;return}
 row.hidden=false;
 const set=(id,side)=>{
  const el=$(id);if(!el)return;
  const b=el.querySelector('b');if(b)b.textContent=clockText(left[side]);
  el.classList.toggle('active',activeTurn===side);
  el.classList.toggle('low',left[side]<=30000);
 };
 set('clockw','w');set('clockb','b');
}
$('board').addEventListener('click',e=>{const q=e.target.closest('.sq');if(q)onSquare(+q.dataset.r,+q.dataset.c)});
const sqEl=(r,c)=>$('board').children[r*8+c];
function animateChessMove(m,prev){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return 0;
 const [fr,fc]=m.from,[tr,tc]=m.to;
 const dst=sqEl(tr,tc).firstElementChild;
 const dur=260,extra=m.prom?300:0;
 if(dst){
  const d=sqEl(tr,tc).getBoundingClientRect(),o=sqEl(fr,fc).getBoundingClientRect();
  dst.animate([{transform:`translate(${o.left-d.left}px,${o.top-d.top}px)`,zIndex:5},{transform:'none',zIndex:5}],{duration:dur,easing:'ease-out'});
  if(m.prom)dst.animate([{transform:'scale(.8)'},{transform:'scale(1.25)'},{transform:'none'}],{duration:extra,delay:dur});
 }
 // побитая фигура исчезает (обычное взятие или взятие на проходе)
 let cs=m.capSq;
 if(!cs){const old=prev[fr][fc];if(old&&old.toLowerCase()==='p'&&fc!==tc&&!prev[tr][tc])cs=[fr,tc]}
 if(cs&&prev[cs[0]]&&prev[cs[0]][cs[1]]){
  const old=prev[cs[0]][cs[1]];
  const g=document.createElement('span');g.className='p ch ghost '+CH.own(old);g.textContent=chessGlyph(old);
  sqEl(cs[0],cs[1]).appendChild(g);
  g.animate([{opacity:1,transform:'scale(1)'},{opacity:0,transform:'scale(.4)'}],{duration:240,fill:'both'}).onfinish=()=>g.remove();
 }
 // рокировка: ладья едет одновременно с королём
 if(m.castle){
  const row=fr,rf=m.castle==='K'?7:0,rt=m.castle==='K'?5:3;
  const rd=sqEl(row,rt).firstElementChild;
  if(rd){
   const d=sqEl(row,rt).getBoundingClientRect(),o=sqEl(row,rf).getBoundingClientRect();
   rd.animate([{transform:`translate(${o.left-d.left}px,${o.top-d.top}px)`,zIndex:5},{transform:'none',zIndex:5}],{duration:dur,easing:'ease-out'});
  }
 }
 return dur+extra+80;
}
function animateMove(m,prev){
 if(isChess())return animateChessMove(m,prev);
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return 0;
 const [fr,fcol]=m.from,[tr,tc]=m.path[m.path.length-1],dst=sqEl(tr,tc).firstElementChild;
 const pts=[m.from,...m.path],step=m.caps.length>1?420:240,dur=step*(pts.length-1),promo=m.king&&!isK(prev[fr][fcol]);
 if(dst){
  const d=sqEl(tr,tc).getBoundingClientRect();
  // шашка прыгает по клеткам пути по очереди, каждый прыжок занимает step мс
  dst.animate(pts.map(([r,c])=>{const q=sqEl(r,c).getBoundingClientRect();return{transform:`translate(${q.left-d.left}px,${q.top-d.top}px)`,zIndex:5,easing:'ease-in-out'}}),{duration:dur});
  if(promo)dst.animate([{transform:'scale(1)'},{transform:'scale(1.4) rotate(12deg)'},{transform:'scale(1)'}],{duration:400,delay:dur});
 }
 // побитая шашка исчезает, когда через неё перепрыгивают
 m.caps.forEach(([r,c],i)=>{const old=prev[r][c];if(!old)return;
  const g=document.createElement('span');g.className='p ghost '+own(old);g.textContent=isK(old)?'\u265b':'';
  sqEl(r,c).appendChild(g);
  g.animate([{opacity:1,transform:'scale(1)'},{opacity:0,transform:'scale(.3)'}],{duration:300,delay:step*i+step*.55,fill:'both'}).onfinish=()=>g.remove()});
 return dur+(promo?400:0)+100;
}
function animateChain(prevPos){ // короткий прыжок одного шага серии
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const cell=sqEl(chain.pos[0],chain.pos[1]),dst=cell.firstElementChild;
 if(!dst)return;
 const d=cell.getBoundingClientRect(),q=sqEl(prevPos[0],prevPos[1]).getBoundingClientRect();
 dst.animate([{transform:`translate(${q.left-d.left}px,${q.top-d.top}px)`,zIndex:5,easing:'ease-in-out'},{transform:'none',zIndex:5}],{duration:220})}
/* --- выбор фигуры при превращении пешки --- */
function showPromo(list){
 promoMoves=list.slice();
 const el=$('promo');
 if(!el)return;
 const row=el.querySelector('.promorow');
 if(row){
  const side=list[0]&&list[0].piece?CH.own(list[0].piece):turn;
  row.className='promorow '+(side==='w'?'w':'b');
 }
 el.hidden=false;
}
function hidePromo(){
 const el=$('promo');
 if(el)el.hidden=true;
 promoMoves=null;
}
function choosePromo(p){
 if(!promoMoves)return;
 const m=promoMoves.find(x=>x.prom===p);
 hidePromo();
 if(m)doMove(m);
}
document.querySelectorAll('#promo .promobtn').forEach(b=>b.onclick=()=>choosePromo(b.dataset.prom));
$('promo').onclick=e=>{if(e.target.id==='promo')hidePromo()};
document.addEventListener('keydown',e=>{ // Escape отменяет выбор превращения или незавершённую серию
 if(e.key!=='Escape')return;
 if(promoMoves){hidePromo();return}
 if(!isChess()&&chain&&!over){chain=null;sel=null;render()}
});
$('resign').onclick=()=>{const b=$('resign');
 if(+b.dataset.ask===gid){resign();return}   // второе нажатие подтверждает
 b.dataset.ask=gid;status();
 setTimeout(()=>{if(+b.dataset.ask===gid){delete b.dataset.ask;status()}},3000)};
$('new').onclick=()=>{if(typeof net!=='undefined'&&net.on&&typeof netAskRematch==='function'){netAskRematch();return}start()};
let resumeAskUntil=0;
function refreshResume(){ // плашка «Продолжить партию» показывается, только если есть сохранение
 let raw=null;try{raw=localStorage.getItem(SAVE)}catch(e){}
 const has=!!raw;
 const banner=$('resume-banner');
 if(banner)banner.hidden=!has;
 resumeAskUntil=0;
 const del=$('resumedelete');
 if(del)del.textContent='Удалить';
 if(!has)return;
 let s=null;try{s=JSON.parse(raw)}catch(e){}
 const info=$('resumeinfo');
 if(!info)return;
 const gm=s&&s.game==='chess'?'chess':'checkers';
 const ic=document.querySelector('#resume-banner .bannericon');
 if(ic){
  if(gm==='chess'){ic.className='bannericon chess';ic.innerHTML='<span class="bchess" aria-hidden="true">♞</span>'}
  else{ic.className='bannericon';ic.innerHTML='<span class="chip w"></span><span class="chip b"></span>'}
 }
 const label=gm==='chess'?'Шахматы':'Шашки';
 let txt='Партия сохранена в браузере';
 if(s&&(s.mode==='bot'||s.mode==='tour')){
  const lvl=s.lvl==='2'?'лёгкий':s.lvl==='6'?'сложный':'средний';
  const side=s.side==='b'?'чёрных':'белых';
  const turn=s.turn===(s.side||'w')?'ваш ход':'ход бота';
  const what=s.mode==='tour'
   ?`Турнир до ${s.match&&s.match.target?s.match.target:'?'} побед · бот (${lvl})`
   :`Против бота (${lvl})`;
  txt=`${label} · ${what} · вы за ${side} · ${turn}`;
 }else if(s&&s.mode==='friend'){
  txt=`${label} · вдвоём на одном экране · ход ${s.turn==='w'?'белых':'чёрных'}`;
 }
 info.textContent=txt;
}
$('resume').onclick=()=>{if(!restore())refreshResume()};
$('resumedelete').onclick=()=>{ // удалить сохранённую партию (подтверждение — второе нажатие)
 const banner=$('resume-banner');
 if(!banner||banner.hidden)return;
 if(Date.now()<resumeAskUntil){
  try{localStorage.removeItem(SAVE)}catch(e){}
  refreshResume();
  return;
 }
 resumeAskUntil=Date.now()+3000;
 $('resumedelete').textContent='Точно удалить?';
 setTimeout(()=>{
  if(resumeAskUntil&&Date.now()>=resumeAskUntil){resumeAskUntil=0;$('resumedelete').textContent='Удалить'}
 },3050);
};
function showOver(){ // уведомление об окончании партии
 if(!over)return;
 $('overtxt').textContent=over;
 const done=match&&match.done;
 $('overmatch').hidden=!done;
 if(done)$('overmatch').textContent=`Турнир окончен: вы ${match.me} : ${match.bot} бот`;
 $('over').hidden=false}
function hideOver(){$('over').hidden=true}
$('overnew').onclick=()=>{hideOver();if(typeof net!=='undefined'&&net.on&&typeof netAskRematch==='function'){netAskRematch();return}start()};
$('overmenu').onclick=()=>{hideOver();show(false)};
$('over').onclick=e=>{if(e.target.id==='over')hideOver()}; // клик по фону — просто закрыть
const show=g=>{$('chooser').hidden=true;$('menu').hidden=g;$('game').hidden=!g;if(g)stopMenuAnim();else{refreshResume();if(typeof netRefreshMenu==='function')netRefreshMenu()}};
function showChooser(){ // стартовый экран выбора игры
 stopMenuAnim();hideOver();hidePromo();
 $('game').hidden=true;$('menu').hidden=true;$('chooser').hidden=false;
 $('title').textContent='Шахматы × Шашки';
}
function setGameType(gm){ // применяет выбранную игру к меню и подсказкам
 gameType=gm==='chess'?'chess':'checkers';
 const chess=gameType==='chess';
 if($('title'))$('title').textContent=chess?'Шахматы':'Шашки';
 document.querySelectorAll('#menu [data-game="checkers"]').forEach(el=>{el.hidden=chess});
 const rc=$('rulebox-checkers'),rh=$('rulebox-chess');
 if(rc)rc.hidden=chess;if(rh)rh.hidden=!chess;
 const nh=$('nethint');
 if(nh)nh.textContent=chess?'Создатель играет белыми, гость — чёрными.':'Создатель играет белыми, гость — чёрными. Условия выше действуют для новой комнаты.';
 const gh=$('gamehint');
 if(gh)gh.textContent=chess?'Белые ходят первыми. Цель — поставить мат королю соперника. Нажмите на фигуру, затем на подсвеченное поле.':'Белые ходят первыми. Взятие обязательно. Для серии взятий нажимайте на поля по очереди.';
 refreshResume();
}
function openGameMenu(gm){
 setGameType(gm);
 $('chooser').hidden=true;$('game').hidden=true;$('menu').hidden=false;
 if($('title'))$('title').textContent=isChess()?'Шахматы':'Шашки';
 menuTab('play');
 refreshResume();
}
document.querySelectorAll('#chooser [data-game]').forEach(b=>b.onclick=()=>openGameMenu(b.dataset.game));
$('back').onclick=()=>showChooser();
document.querySelectorAll('[data-play]').forEach(b=>b.onclick=()=>{const [m,l]=b.dataset.play.split(',');$('mode').value=m;if(l)$('lvl').value=l;match=null;show(true);start()});
document.querySelectorAll('[data-tour]').forEach(b=>b.onclick=()=>{$('mode').value='tour';match={target:+b.dataset.tour,me:0,bot:0,done:false};show(true);start()});
let menuAnim=null; // анимация высоты меню при смене режима
function stopMenuAnim(){
 if(menuAnim){const a=menuAnim;menuAnim=null;try{a.cancel()}catch(e){}}
 const m=$('menu');if(m){m.style.height='';m.style.overflow=''}
}
function menuTab(name){ // активная карточка режима и только её настройки
 const menu=$('menu');
 const cur=document.querySelector('.modecard.active');
 const prev=cur?cur.dataset.tab:null;
 const animate=!!prev&&prev!==name&&menu&&!menu.hidden&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
 const fromH=animate?menu.getBoundingClientRect().height:0;
 stopMenuAnim();
 document.querySelectorAll('[data-tab]').forEach(x=>{
  const on=x.dataset.tab===name;x.classList.toggle('active',on);x.setAttribute('aria-selected',String(on))});
 ['play','friend','tour','net'].forEach(t=>{
  const p=$('tab-'+t);if(p)p.hidden=t!==name});
 document.querySelectorAll('#menu [data-modes]').forEach(el=>{
  el.hidden=!el.dataset.modes.split(' ').includes(name)});
 if(name==='tour')trophies();
 if(name==='net'&&typeof netRefreshMenu==='function')netRefreshMenu();
 if(!animate)return;
 const toH=menu.getBoundingClientRect().height;
 if(Math.abs(toH-fromH)<0.5)return;
 // держим старую высоту и плавно растягиваем/сжимаем меню до новой
 menu.style.overflow='hidden';
 menu.style.height=fromH+'px';
 const a=menu.animate([{height:fromH+'px'},{height:toH+'px'}],{duration:320,easing:'cubic-bezier(.3,.7,.3,1)'});
 menuAnim=a;
 const finish=()=>{if(menuAnim===a){menuAnim=null;menu.style.height='';menu.style.overflow=''}};
 a.onfinish=finish;
 a.oncancel=finish;
}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>menuTab(b.dataset.tab));
function trophies(){ // список завершённых турниров из localStorage (только для выбранной игры)
 let h=[];try{h=JSON.parse(localStorage.getItem('tournaments')||'[]')}catch(e){}
 h=h.filter(t=>(t.g||'checkers')===gameType);
 const el=$('trophies');
 if(!h.length){el.hidden=true;return}
 el.hidden=false;
 el.innerHTML='<p class="th">Завершённые турниры</p>'+h.map(t=>
  `<p class="${t.me>t.bot?'win':'lose'}">${t.me>t.bot?'Победа':'Поражение'} ${t.me} : ${t.bot} · до ${t.target} побед · ${t.when}</p>`).join('')}
document.querySelectorAll('[data-side]').forEach(b=>b.onclick=()=>{
 $('side').value=b.dataset.side;
 document.querySelectorAll('[data-side]').forEach(x=>{
  const on=x===b;x.classList.toggle('active',on);x.setAttribute('aria-pressed',String(on))})});
document.querySelectorAll('[data-lvl]').forEach(b=>b.onclick=()=>{
 $('lvl').value=b.dataset.lvl;
 document.querySelectorAll('[data-lvl]').forEach(x=>{
  const on=x.dataset.lvl===b.dataset.lvl;x.classList.toggle('active',on);x.setAttribute('aria-pressed',String(on))})});
function setTimerChoice(v){
 const val=[0,5,10,20].includes(Number(v))?String(Number(v)):'0';
 const inp=$('timer');if(inp)inp.value=val;
 document.querySelectorAll('[data-timer]').forEach(x=>{
  const on=x.dataset.timer===val;x.classList.toggle('active',on);x.setAttribute('aria-pressed',String(on))});
}
document.querySelectorAll('[data-timer]').forEach(b=>b.onclick=()=>setTimerChoice(b.dataset.timer));
$('tomenu').onclick=()=>{
 if(typeof net!=='undefined'&&net.on&&typeof netLeaveToMenu==='function'){netLeaveToMenu();return}
 if(typeof clockPause==='function')clockPause();
 saveGame();
 gid++;busy=false;chain=null;hidePromo();show(false)};
setInterval(()=>{if(typeof updateClocks==='function')updateClocks()},250);
$('rules').onclick=()=>{
 const box=$('rulebox');box.hidden=!box.hidden;
 $('rules').setAttribute('aria-expanded',String(!box.hidden))};
setGameType('checkers');
setTimerChoice(0);
refreshResume();
start(false);menuTab('play'); // при загрузке страницы готовим состояние, не затирая сохранение
showChooser(); // стартовый экран: заголовок «Шахматы × Шашки» и две кнопки
