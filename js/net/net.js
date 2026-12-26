/* ===== Сетевой режим: комнаты, SSE и синхронизация партии =====
   Сервер (server.js) хранит доску и проверяет ходы, а браузер показывает
   состояние и отправляет ход. Связь: POST для действий, SSE для обновлений. */
var NET_SAVE='checkers.net';
var net={ // var, а не const: к объекту обращаются game.js и ui.js, загруженные раньше
 on:false,        // мы на экране сетевой партии
 code:null, side:null, token:null,
 state:null, moveNo:-1, timerAt:0,
 es:null,         // EventSource
 sending:false,   // ход отправлен, ждём ответ сервера
 note:'',         // временное сообщение об ошибке в игре
 deleteAskUntil:0,// подтверждение удаления партии действует 3 секунды
 checking:false
};

async function netApi(method,url,body){
 let r;
 try{
  r=await fetch(url,{
   method,
   headers:body?{'Content-Type':'application/json'}:undefined,
   body:body?JSON.stringify(body):undefined,
   cache:'no-store'
  });
 }catch(e){
  const err=new Error('Нет связи с сервером. Проверьте, что server.js запущен, а компьютеры в одной сети.');
  err.status=0;
  throw err;
 }
 let data=null;
 try{data=await r.json()}catch(e){}
 if(!r.ok){
  const err=new Error(data&&data.error?data.error:`Ошибка сервера (${r.status})`);
  err.status=r.status;
  throw err;
 }
 return data||{};
}

/* --- сохранение сессии вкладки (переживает перезагрузку страницы) --- */
function netSaveSession(){
 try{sessionStorage.setItem(NET_SAVE,JSON.stringify({code:net.code,side:net.side,token:net.token}))}catch(e){}
}
function netLoadSession(){
 try{
  const s=JSON.parse(sessionStorage.getItem(NET_SAVE)||'null');
  if(s&&typeof s.code==='string'&&(s.side==='w'||s.side==='b')&&typeof s.token==='string')return s;
 }catch(e){}
 return null;
}
function netClearSession(){
 try{sessionStorage.removeItem(NET_SAVE)}catch(e){}
}

function netShowError(msg){
 const el=$('neterr');
 if(!el)return;
 if(msg){el.textContent=msg;el.hidden=false}
 else{el.textContent='';el.hidden=true}
}
function netShowNotice(msg){
 const el=$('netmsg');
 if(!el)return;
 if(msg){el.textContent=msg;el.hidden=false}
 else{el.textContent='';el.hidden=true}
}
function netSwitchTab(name){
 const b=document.querySelector(`[data-tab="${name}"]`);
 if(b)b.click();
}

/* --- вход в комнату --- */
async function netCreate(){
 netShowError('');netShowNotice('');
 const btn=$('netcreate');
 if(btn)btn.disabled=true;
 try{
  const body={game:gameType,timer:Number($('timer').value)||0};
  if(gameType==='checkers'){
   body.gv=$('give').checked;body.freeCap=$('freecap').checked;
   body.fast=$('fast').checked;body.noKings=$('nokings').checked;
  }
  const data=await netApi('POST','/api/rooms',body);
  if(gameType==='chess'&&(!data||!data.state||data.state.game!=='chess')){
   // старый запущенный сервер не знает про шахматы и создаёт шашки — не открываем чужую игру
   if(data&&data.code&&data.token){
    try{await netApi('POST',`/api/rooms/${encodeURIComponent(data.code)}/delete`,{side:data.side,token:data.token})}catch(e){}
   }
   netShowError('Сервер запущен старой версией и создал шашки вместо шахмат. Закройте окно сервера и снова запустите start-server.bat, затем обновите страницу.');
   return;
  }
  netEnter(data.code,data.side,data.token,data.state);
 }catch(e){netShowError(e.message)}
 finally{if(btn)btn.disabled=false}
}
async function netJoin(){
 netShowError('');netShowNotice('');
 const el=$('netcode');
 const code=((el&&el.value)||'').trim().toUpperCase();
 if(!/^[A-Z0-9]{4}$/.test(code)){
  netShowError('Введите четырёхзначный код комнаты, например ABCD');
  if(el)el.focus();
  return;
 }
 const btn=$('netjoin');
 if(btn)btn.disabled=true;
 try{
  const data=await netApi('POST',`/api/rooms/${encodeURIComponent(code)}/join`,{});
  netEnter(data.code,data.side,data.token,data.state);
 }catch(e){netShowError(e.message)}
 finally{if(btn)btn.disabled=false}
}

function netEnter(code,side,token,state){
 if(state&&state.game&&typeof setGameType==='function')setGameType(state.game==='chess'?'chess':'checkers');
 net.on=true;
 net.code=code;net.side=side;net.token=token;
 net.state=null;net.moveNo=-1;net.timerAt=0;net.sending=false;net.note='';net.checking=false;net.deleteAskUntil=0;
 netShowError('');netShowNotice('');
 netSaveSession();
 if(typeof stopClockTick==='function')stopClockTick();
 gid++;busy=false;animUntil=0;sel=null;chain=null;match=null;over=null;winner=null;
 $('mode').value='net';
 hideOver();if(typeof hidePromo==='function')hidePromo();
 netApplyState(state,true);
 show(true);
 netOpenStream();
}

/* --- поток обновлений (Server-Sent Events) --- */
function netStopStream(){
 const es=net.es;
 net.es=null;
 if(es){try{es.close()}catch(e){}}
}
function netOpenStream(){
 netStopStream();
 const url=`/api/rooms/${encodeURIComponent(net.code)}/events?side=${net.side}&token=${encodeURIComponent(net.token)}`;
 const es=new EventSource(url);
 net.es=es;
 es.addEventListener('state',e=>{
  if(net.es!==es)return;
  let state;
  try{state=JSON.parse(e.data)}catch(err){return}
  netApplyState(state,false);
 });
 es.addEventListener('closed',e=>{
  if(net.es!==es)return;
  let data={};
  try{data=JSON.parse(e.data)}catch(err){}
  const by=data&&data.by;
  netHandleClosed(by&&by!==net.side?'Соперник удалил партию':'Партия удалена');
 });
 es.onerror=()=>{
  if(net.es!==es||!net.on)return;
  status(); // показываем, что связь могла пропасть
  netVerifyAlive(es); // если комнаты больше нет — вернёмся в меню с объяснением
 };
}

async function netVerifyAlive(es){
 if(net.checking)return;
 net.checking=true;
 try{
  const r=await fetch(`/api/rooms/${encodeURIComponent(net.code)}/state?side=${net.side}&token=${encodeURIComponent(net.token)}`,{cache:'no-store'});
  if(r.status===403||r.status===404){
   if(net.es===es&&net.on){
    const msg=r.status===404
     ?'Комната больше не существует (сервер перезапущен или партия удалена). Создайте новую.'
     :'Не удалось подтвердить вход в комнату. Создайте новую комнату.';
    netHandleClosed(msg);
   }
  }
 }catch(e){/* сервер недоступен — EventSource сам переподключится */}
 finally{net.checking=false}
}

/** Выход из удалённой или закрытой комнаты: чистим сессию и возвращаемся в меню. */
function netHandleClosed(msg){
 netStopStream();
 netClearSession();
 net.on=false;net.state=null;net.code=null;net.side=null;net.token=null;
 net.sending=false;net.note='';net.deleteAskUntil=0;
 gid++;busy=false;chain=null;sel=null;
 hideOver();
 show(false);
 netRefreshMenu();
 netSwitchTab('net');
 netShowNotice(msg||'Партия удалена');
}

/* --- удаление партии (комнаты) --- */
async function netDeleteGame(){
 if(!net.on||!net.code)return;
 net.deleteAskUntil=0;
 const code=net.code,side=net.side,token=net.token;
 try{
  await netApi('POST',`/api/rooms/${encodeURIComponent(code)}/delete`,{side,token});
  netHandleClosed('Партия удалена');
 }catch(e){
  if(e.status===404||e.status===403)netHandleClosed('Партия удалена');
  else netNote(e.message);
 }
}
function netAskDeleteGame(){
 if(!net.on)return;
 if(Date.now()<net.deleteAskUntil){netDeleteGame();return}
 net.deleteAskUntil=Date.now()+3000;
 netRenderControls();
 setTimeout(()=>{
  if(net.deleteAskUntil&&Date.now()>=net.deleteAskUntil){net.deleteAskUntil=0;netRenderControls()}
 },3050);
}
async function netDeleteFromMenu(){
 const s=netLoadSession();
 if(!s)return;
 net.deleteAskUntil=0;
 try{
  await netApi('POST',`/api/rooms/${encodeURIComponent(s.code)}/delete`,{side:s.side,token:s.token});
 }catch(e){
  if(e.status!==404&&e.status!==403){netShowError(e.message);return}
 }
 netClearSession();
 netShowError('');
 netShowNotice('Партия удалена');
 netRefreshMenu();
}
function netAskDeleteFromMenu(){
 if(Date.now()<net.deleteAskUntil){netDeleteFromMenu();return}
 net.deleteAskUntil=Date.now()+3000;
 netRefreshMenu();
 setTimeout(()=>{
  if(net.deleteAskUntil&&Date.now()>=net.deleteAskUntil){net.deleteAskUntil=0;netRefreshMenu()}
 },3050);
}

/* --- применение состояния сервера к экрану --- */
function netApplyState(state,initial){
 const prevBoard=board;
 const prevMoveNo=net.moveNo;
 const changed=!initial&&state.moveNo!==prevMoveNo;
 const gm=state.game==='chess'?'chess':'checkers';
 if(gameType!==gm&&typeof setGameType==='function')setGameType(gm);
 if(initial||changed||state.status==='over'||state.status==='waiting'){
  chain=null;sel=null;
  if(typeof hidePromo==='function')hidePromo();
 }
 net.state=state;
 net.moveNo=state.moveNo;
 net.timerAt=Date.now();
 net.sending=false;
 if(changed)net.note='';
 board=state.board;
 turn=state.turn;
 half=state.half;
 last=state.last;
 if(gm==='chess'){
  gv=false;freeCap=false;fastGame=false;noKings=false;
  castling={wK:!!(state.castling&&state.castling.wK),wQ:!!(state.castling&&state.castling.wQ),
   bK:!!(state.castling&&state.castling.bK),bQ:!!(state.castling&&state.castling.bQ)};
  ep=Array.isArray(state.ep)?state.ep.slice():null;
  rep=[];chessFull=state.full||1;
 }else{
  gv=!!state.gv;
  freeCap=!!state.freeCap;  // условия комнаты — их проверяет сервер
  fastGame=!!state.fast;
  noKings=!!state.noKings;
  castling={wK:true,wQ:true,bK:true,bQ:true};ep=null;rep=[];chessFull=1;
 }
 over=state.over||null;
 winner=state.winner||null;
 match=null;
 human=net.side; // доска всегда в одной ориентации: белые внизу, чёрные сверху
 busy=false;
 moves=positionMoves();
 if(state.status!=='over')hideOver();
 render();
 let ad=0;
 if(changed&&state.last){
  ad=animateMove(state.last,prevBoard)||0;
  animUntil=Date.now()+ad;
 }
 if(state.status==='over'&&over){ // окно результата — после анимации последнего хода
  const g=gid;
  setTimeout(()=>{
   if(g!==gid||net.state!==state||!net.on||!over)return;
   showOver();
  },ad+150);
 }
 netRenderControls();
}

/* --- отправка действий на сервер --- */
async function netSendMove(m){
 if(!net.on||net.sending)return;
 net.sending=true;
 net.note='';
 status();
 const roomCode=net.code,moveNo=net.moveNo;
 try{
  await netApi('POST',`/api/rooms/${encodeURIComponent(roomCode)}/move`,{side:net.side,token:net.token,move:m});
  // обычно состояние сразу приходит по SSE; подстрахуемся, если поток задержался
  setTimeout(()=>{
   if(net.on&&net.code===roomCode&&net.moveNo===moveNo&&net.sending)netFetchState();
  },1500);
 }catch(e){
  net.sending=false;
  netNote(e.message);
  try{ // откатываем незавершённый ход к состоянию сервера
   const data=await netApi('GET',`/api/rooms/${encodeURIComponent(roomCode)}/state?side=${net.side}&token=${encodeURIComponent(net.token)}`);
   if(net.on&&net.code===roomCode)netApplyState(data.state,false);
  }catch(err){status()}
 }
}
async function netFetchState(){
 if(!net.on)return;
 try{
  const data=await netApi('GET',`/api/rooms/${encodeURIComponent(net.code)}/state?side=${net.side}&token=${encodeURIComponent(net.token)}`);
  if(net.on)netApplyState(data.state,false);
 }catch(e){/* связь ещё не восстановилась */}
}
async function netResign(){
 if(!net.on)return;
 try{
  await netApi('POST',`/api/rooms/${encodeURIComponent(net.code)}/resign`,{side:net.side,token:net.token});
 }catch(e){netNote(e.message)}
}
async function netAskRematch(){
 if(!net.on||!net.state)return;
 const cancel=net.state.rematch.includes(net.side); // повторный клик снимает своё предложение
 try{
  await netApi('POST',`/api/rooms/${encodeURIComponent(net.code)}/rematch`,{side:net.side,token:net.token,cancel});
 }catch(e){netNote(e.message)}
}

/* --- меню и возврат в партию --- */
function netLeaveToMenu(){
 gid++;busy=false;chain=null;sel=null;if(typeof hidePromo==='function')hidePromo();
 netStopStream();
 net.on=false;net.sending=false;net.note='';net.deleteAskUntil=0;
 hideOver();
 show(false);
 netRefreshMenu();
}
async function netResume(){
 const s=netLoadSession();
 if(!s){netRefreshMenu();return}
 netShowError('');netShowNotice('');
 const btn=$('netresume');
 if(btn)btn.disabled=true;
 try{
  const data=await netApi('GET',`/api/rooms/${encodeURIComponent(s.code)}/state?side=${s.side}&token=${encodeURIComponent(s.token)}`);
  netEnter(s.code,s.side,s.token,data.state);
 }catch(e){
  netShowError(e.message);
  if(e.status===403||e.status===404){netClearSession();netRefreshMenu()}
 }finally{if(btn)btn.disabled=false}
}
function netRefreshMenu(){
 const b=$('netresume'),d=$('netdeletemenu');
 const s=netLoadSession(),showBtns=!!s&&!net.on;
 if(b){
  if(showBtns){
   b.hidden=false;
   b.innerHTML=`Вернуться в сетевую партию (<span class="roomcode">${netEsc(s.code)}</span>)`;
  }else b.hidden=true;
 }
 if(d){
  if(showBtns){
   d.hidden=false;
   d.innerHTML=Date.now()<net.deleteAskUntil
    ?'Точно удалить партию?'
    :`Удалить партию (<span class="roomcode">${netEsc(s.code)}</span>)`;
  }else d.hidden=true;
 }
}

/* --- мелкие помощники интерфейса --- */
function netEsc(s){
 return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function netNote(msg){
 net.note=msg||'';
 netRenderControls();
 if(msg){
  const m=msg;
  setTimeout(()=>{if(net.note===m){net.note='';netRenderControls()}},6000);
 }
}
function netRenderControls(){
 const box=$('netinfo');
 if(!box)return;
 const st=net.state;
 if(!net.on||!st){box.hidden=true;return}
 box.hidden=false;
 const opp=net.side==='w'?'b':'w';
 const my=net.side==='w'?'за белых':'за чёрных';
 const link=location.origin+'/?room='+encodeURIComponent(st.code);
 const conds=[];
 if((st.game||'checkers')==='chess'){
  conds.push('шахматы');
 }else{
  if(st.gv)conds.push('поддавки');
  if(st.freeCap)conds.push('без обязательного взятия');
  if(st.fast)conds.push('быстрая партия');
  if(st.noKings)conds.push('без дамок');
 }
 const condText=conds.length?' · '+conds.join(', '):'';
 let h=`<div>Комната <span class="code">${netEsc(st.code)}</span> · вы играете ${my}${condText}</div>`;
 if(st.status==='waiting'){
  h+='<div>Пусть второй игрок откроет эту ссылку или введёт код в меню → «По сети»:</div>';
  h+=`<div class="link"><a href="${netEsc(link)}" target="_blank" rel="noopener">${netEsc(link)}</a></div>`;
 }else if(st.status==='playing'&&!st.online[opp]){
  h+='<div>Соперник отключился — партия сохранится, когда он вернётся.</div>';
 }
 let acts='';
 if(st.status==='waiting')acts+='<button type="button" id="netcopy">Копировать ссылку</button>';
 acts+=`<button type="button" id="netdelete" class="netdel">${Date.now()<net.deleteAskUntil?'Точно удалить?':'Удалить партию'}</button>`;
 h+=`<div class="netacts">${acts}</div>`;
 if(net.note)h+=`<p id="netnote" role="alert">${netEsc(net.note)}</p>`;
 box.innerHTML=h;
 const cp=$('netcopy');
 if(cp)cp.onclick=()=>netCopyLink(link);
 const del=$('netdelete');
 if(del)del.onclick=netAskDeleteGame;

 const label=st.rematch.includes(net.side)
  ?'Отменить предложение'
  :(st.rematch.includes(opp)?'Принять новую партию':'Новая игра');
 const nb=$('new'),ob=$('overnew');
 if(nb){nb.textContent=label;nb.disabled=st.status==='waiting'}
 if(ob)ob.textContent=st.rematch.includes(net.side)?'Отменить':(st.rematch.includes(opp)?'Принять':'Новая игра');
}
async function netCopyLink(link){
 try{
  if(navigator.clipboard&&window.isSecureContext){
   await navigator.clipboard.writeText(link);
  }else{
   const ta=document.createElement('textarea');
   ta.value=link;ta.setAttribute('readonly','');
   ta.style.position='fixed';ta.style.top='-1000px';ta.style.opacity='0';
   document.body.appendChild(ta);ta.select();
   document.execCommand('copy');
   ta.remove();
  }
  const btn=$('netcopy');
  if(btn)btn.textContent='Ссылка скопирована';
 }catch(e){netNote('Не удалось скопировать — выделите ссылку вручную')}
}

/* --- инициализация меню --- */
function netInitMenu(){
 const create=$('netcreate'),join=$('netjoin'),code=$('netcode'),resume=$('netresume'),delMenu=$('netdeletemenu');
 if(create)create.onclick=netCreate;
 if(join)join.onclick=netJoin;
 if(resume)resume.onclick=netResume;
 if(delMenu)delMenu.onclick=netAskDeleteFromMenu;
 if(code){
  code.addEventListener('input',()=>{
   code.value=code.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,4);
  });
  code.addEventListener('keydown',e=>{
   if(e.key==='Enter'){e.preventDefault();netJoin()}
  });
 }
 // ссылка вида http://192.168.1.5:8080/?room=ABCD открывает режим «По сети» с готовым кодом
 let room='';
 try{
  room=(new URLSearchParams(location.search).get('room')||'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,4);
 }catch(e){}
 if(room){
  if(typeof openGameMenu==='function'&&$('chooser')&&!$('chooser').hidden)openGameMenu('checkers');
  if(code)code.value=room;
  netSwitchTab('net');
  const s=netLoadSession();
  if(s&&s.code===room)netResume(); // та же вкладка перезагрузилась — возвращаемся в партию
 }
 netRefreshMenu();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',netInitMenu);
else netInitMenu();
