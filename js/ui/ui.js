/* ===== Интерфейс: отрисовка, клики, меню ===== */
function render(){
 let targets,must=[];
 if(chain){ // идёт серия взятий: показываем шашку на новом поле, побитые — призраками
  targets=chainNext().map(m=>m.to)
 }else{
  targets=cands().map(m=>m.path[0]);
  must=!freeCap&&!busy&&!over&&moves.length&&moves[0].caps.length&&(!human||turn===human)?moves.map(m=>m.from):[]}
 let h='';
 for(let dr=0;dr<8;dr++)for(let c=0;c<8;c++){
  const r=dr,bc=c;let p=board[r][bc];const cl=['sq'];
  if(chain){ // шашка стоит на pos; если серия вернула её на старт — показываем на стартовом поле
   if(eq(chain.pos,[r,bc]))p=chain.piece;
   else if(eq(chain.from,[r,bc]))p=null;
   else if(chain.caps.some(x=>eq(x,[r,bc])))cl.push('dead')}
  if((r+bc)%2)cl.push('d');
  if(sel&&eq(sel,[r,bc]))cl.push('sel');
  if(!sel&&must.some(s=>eq(s,[r,bc])))cl.push('must');
  if(last&&(eq(last.from,[r,bc])||eq(last.path[last.path.length-1],[r,bc])))cl.push('last');
  if(targets.some(t=>eq(t,[r,bc])))cl.push('go');
  h+=`<button class="${cl.join(' ')}" data-r="${dr}" data-c="${c}" aria-label="Поле ${'abcdefgh'[bc]}${8-r}">${p?`<span class="p ${own(p)}${isK(p)?' k':''}">${isK(p)?'♛':''}</span>`:''}</button>`}
 $('board').innerHTML=h;
 $('ranks').innerHTML=[0,1,2,3,4,5,6,7].map(dr=>`<span>${8-dr}</span>`).join('');
 $('files').innerHTML=[0,1,2,3,4,5,6,7].map(c=>`<span>${'abcdefgh'[c]}</span>`).join('');
 status()}
function status(){
 const n=s=>board.flat().filter(p=>own(p)===s).length;
 const netOn=typeof net!=='undefined'&&net.on; // net объявлен в js/net/net.js через var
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
$('board').addEventListener('click',e=>{const q=e.target.closest('.sq');if(q)onSquare(+q.dataset.r,+q.dataset.c)});
const sqEl=(r,c)=>$('board').children[r*8+c];
function animateMove(m,prev){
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
document.addEventListener('keydown',e=>{ // Escape отменяет незавершённую серию (ничего ещё не применено)
 if(e.key==='Escape'&&chain&&!over){chain=null;sel=null;render()}});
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
 let txt='Партия сохранена в браузере';
 if(s&&(s.mode==='bot'||s.mode==='tour')){
  const lvl=s.lvl==='2'?'лёгкий':s.lvl==='6'?'сложный':'средний';
  const side=s.side==='b'?'чёрных':'белых';
  const turn=s.turn===(s.side||'w')?'ваш ход':'ход бота';
  txt=s.mode==='tour'
   ?`Турнир до ${s.match&&s.match.target?s.match.target:'?'} побед · бот (${lvl}) · вы за ${side} · ${turn}`
   :`Против бота (${lvl}) · вы за ${side} · ${turn}`;
 }else if(s&&s.mode==='friend'){
  txt=`Вдвоём на одном экране · ход ${s.turn==='w'?'белых':'чёрных'}`;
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
const show=g=>{$('menu').hidden=g;$('game').hidden=!g;if(g)stopMenuAnim();else{refreshResume();if(typeof netRefreshMenu==='function')netRefreshMenu()}};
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
function trophies(){ // список завершённых турниров из localStorage
 let h=[];try{h=JSON.parse(localStorage.getItem('tournaments')||'[]')}catch(e){}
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
$('tomenu').onclick=()=>{if(typeof net!=='undefined'&&net.on&&typeof netLeaveToMenu==='function'){netLeaveToMenu();return}gid++;busy=false;chain=null;show(false)};
$('rules').onclick=()=>{
 const box=$('rulebox');box.hidden=!box.hidden;
 $('rules').setAttribute('aria-expanded',String(!box.hidden))};
refreshResume();start(false);menuTab('play'); // при загрузке страницы готовим состояние, не затирая сохранение
