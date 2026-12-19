/* ===== Интерфейс: отрисовка, клики, меню ===== */
function render(){
 let targets,must=[];
 if(chain){ // идёт серия взятий: показываем шашку на новом поле, побитые — призраками
  targets=chainNext().map(m=>m.to)
 }else{
  targets=cands().map(m=>m.path[0]);
  must=!busy&&!over&&moves.length&&moves[0].caps.length&&(!human||turn===human)?moves.map(m=>m.from):[]}
 let h='';
 for(let dr=0;dr<8;dr++)for(let c=0;c<8;c++){
  const r=fy(dr),bc=fc(c);let p=board[r][bc];const cl=['sq'];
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
 $('ranks').innerHTML=[0,1,2,3,4,5,6,7].map(dr=>`<span>${8-fy(dr)}</span>`).join('');
 $('files').innerHTML=[0,1,2,3,4,5,6,7].map(c=>`<span>${'abcdefgh'[fc(c)]}</span>`).join('');
 status()}
function status(){
 const n=s=>board.flat().filter(p=>own(p)===s).length;
 $('resign').disabled=!!over;$('resign').textContent=+$('resign').dataset.ask===gid?'Точно сдаться?':'Сдаться';
 let s=over?over:(chain?'Продолжайте бой той же шашкой: выберите следующее поле взятия':(busy?'Бот думает…':`${human?(turn===human?'Ваш ход':'Ход бота'):`Ход ${turn==='w'?'белых':'чёрных'}`} · белых ${n('w')}, чёрных ${n('b')}`+((!human||turn===human)&&moves.length&&moves[0].caps.length?' · нужно бить!':'')));
 $('score').textContent=match?`Вы ${match.me} : ${match.bot} бот · до ${match.target} побед`+(match.done?(match.me>match.bot?' — вы выиграли турнир!':' — бот выиграл турнир!'):''):'';
 $('status').textContent=s}
$('board').addEventListener('click',e=>{const q=e.target.closest('.sq');if(q)onSquare(+q.dataset.r,+q.dataset.c)});
const sqEl=(r,c)=>$('board').children[fy(r)*8+fc(c)];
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
$('new').onclick=()=>start();
function refreshResume(){ // «Продолжить партию» показываем, только если есть сохранение
 let has=false;try{has=!!localStorage.getItem(SAVE)}catch(e){}
 $('resume').hidden=!has}
$('resume').onclick=()=>{if(!restore())refreshResume()};
function showOver(){ // уведомление об окончании партии
 if(!over)return;
 $('overtxt').textContent=over;
 const done=match&&match.done;
 $('overmatch').hidden=!done;
 if(done)$('overmatch').textContent=`Турнир окончен: вы ${match.me} : ${match.bot} бот`;
 $('over').hidden=false}
function hideOver(){$('over').hidden=true}
$('overnew').onclick=()=>{hideOver();start()};
$('overmenu').onclick=()=>{hideOver();show(false)};
$('over').onclick=e=>{if(e.target.id==='over')hideOver()}; // клик по фону — просто закрыть
const show=g=>{$('menu').hidden=g;$('game').hidden=!g;if(!g)refreshResume()};
document.querySelectorAll('[data-play]').forEach(b=>b.onclick=()=>{const [m,l]=b.dataset.play.split(',');$('mode').value=m;if(l)$('lvl').value=l;match=null;show(true);start()});
document.querySelectorAll('[data-tour]').forEach(b=>b.onclick=()=>{$('mode').value='tour';match={target:+b.dataset.tour,me:0,bot:0,done:false};show(true);start()});
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{
 document.querySelectorAll('[data-tab]').forEach(x=>{
  const on=x===b;x.classList.toggle('active',on);x.setAttribute('aria-selected',on)});
 $('tab-play').hidden=b.dataset.tab!=='play';
 $('tab-tour').hidden=b.dataset.tab!=='tour';
 if(b.dataset.tab==='tour')trophies()});
function trophies(){ // список завершённых турниров из localStorage
 let h=[];try{h=JSON.parse(localStorage.getItem('tournaments')||'[]')}catch(e){}
 const el=$('trophies');
 if(!h.length){el.hidden=true;return}
 el.hidden=false;
 el.innerHTML='<p class="th">Завершённые турниры</p>'+h.map(t=>
  `<p class="${t.me>t.bot?'win':'lose'}">${t.me>t.bot?'Победа':'Поражение'} ${t.me} : ${t.bot} · до ${t.target} побед · ${t.when}</p>`).join('')}
document.querySelectorAll('[data-side]').forEach(b=>b.onclick=()=>{
 $('side').value=b.dataset.side;
 document.querySelectorAll('[data-side]').forEach(x=>x.classList.toggle('active',x===b))});
$('tomenu').onclick=()=>{gid++;busy=false;chain=null;show(false)};
$('rules').onclick=()=>{$('rulebox').hidden=!$('rulebox').hidden};
refreshResume();start(false); // при загрузке страницы просто готовим состояние, не затирая сохранение
