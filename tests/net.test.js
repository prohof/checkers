/* ===== Тесты сетевого режима: node tests/net.test.js =====
   Часть 1 — чистая логика комнат (server/room-logic.js).
   Часть 2 — живой HTTP+SSE сервер (server.js) на случайном порту 127.0.0.1.
   Внешние зависимости не нужны. */
'use strict';
const RL=require('../server/room-logic.js');
const {createServer}=require('../server.js');

let pass=0,fail=0;
function ok(cond,msg){
 if(cond){pass++;return}
 fail++;console.log('  ПРОВАЛ: '+msg);
}
function section(t){console.log('\n== '+t)}
const clone=o=>JSON.parse(JSON.stringify(o));
const mv=m=>({from:m.from.slice(),path:m.path.map(p=>p.slice()),caps:m.caps.map(p=>p.slice()),king:!!m.king});
function empty(){return Array.from({length:8},()=>Array(8).fill(null))}
function count(b,side){let n=0;for(const row of b)for(const p of row)if(p&&p.toLowerCase()===side)n++;return n}
function freshRoom(opts={}){
 const room=RL.createRoom({code:'TEST',tokenW:'w-token',gv:!!opts.gv});
 RL.joinRoom(room,'b-token');
 if(opts.board)room.board=opts.board;
 return room;
}

/* ================= Часть 1. Логика комнат ================= */

section('Комната: создание, вход и первый ход');
{
 const room=RL.createRoom({code:'ABCD',tokenW:'secret-w'});
 const st=RL.publicState(room);
 ok(st.status==='waiting','новая комната ждёт второго игрока');
 ok(st.turn==='w','белые ходят первыми');
 ok(count(st.board,'w')===12&&count(st.board,'b')===12,'на доске 12 белых и 12 чёрных');
 ok(st.moveNo===0&&st.over===null&&st.winner===null,'начальное состояние партии');
 ok(st.online.w===false&&st.online.b===false,'никого нет в сети');
 ok(st.wins.w===0&&st.wins.b===0,'счёт 0:0');
 ok(!('players' in st)&&!('_clients' in st)&&!JSON.stringify(st).includes('secret-w'),'состояние не выдаёт токены');

 const firstMove=RL.R.genMoves(room.board,'w')[0];
 const rWait=RL.makeMove(room,'w',mv(firstMove));
 ok(!rWait.ok,'до прихода второго игрока ходить нельзя');

 const j1=RL.joinRoom(room,'secret-b');
 ok(j1.ok&&j1.side==='b'&&!j1.already,'второй игрок занял место за чёрных');
 ok(room.status==='playing','после входа партия началась');
 const j2=RL.joinRoom(room,'other-token');
 ok(!j2.ok,'третьего игрока в комнату не пускают');
 const j3=RL.joinRoom(room,'secret-b');
 ok(j3.ok&&j3.already,'тот же игрок может переподключиться');
 ok(!JSON.stringify(RL.publicState(room)).includes('secret-b'),'токен гостя тоже не утекает');

 ok(!RL.makeMove(room,'b',mv(RL.R.genMoves(room.board,'b')[0])).ok,'нельзя ходить за соперника');
 ok(!RL.makeMove(room,'w',{from:[0,0],path:[[1,1]],caps:[],king:false}).ok,'нельзя ходить с пустого поля');

 const r1=RL.makeMove(room,'w',mv(firstMove));
 ok(r1.ok&&!r1.finished,'первый ход белых принят');
 ok(room.turn==='b'&&room.moveNo===1,'очередь перешла к чёрным');
 ok(room.half===0,'тихий ход простой шашкой обнуляет счётчик ничьей');
 ok(room.board[firstMove.from[0]][firstMove.from[1]]===null,'шашка ушла со старого поля');
 const [tr,tc]=firstMove.path[firstMove.path.length-1];
 ok(room.board[tr][tc]==='w','шашка встала на новое поле');
 ok(room.last.from[0]===firstMove.from[0]&&room.last.from[1]===firstMove.from[1],'последний ход сохранён');
 ok(!RL.makeMove(room,'w',mv(firstMove)).ok,'повторный ход белыми подряд отклонён');

 const bm=RL.R.genMoves(room.board,'b')[0];
 const r2=RL.makeMove(room,'b',mv(bm));
 ok(r2.ok&&room.turn==='w'&&room.moveNo===2,'ход чёрных принят');
}

section('Обязательное взятие и серия из двух прыжков');
{
 const room=freshRoom();
 const b=empty();
 b[5][4]='w';b[4][3]='b';b[2][1]='b';b[6][7]='b';b[7][0]='w';
 room.board=b;

 const rSimple=RL.makeMove(room,'w',{from:[7,0],path:[[6,1]],caps:[],king:false});
 ok(!rSimple.ok,'при наличии взятия простой ход отклонён');
 const rPart=RL.makeMove(room,'w',{from:[5,4],path:[[3,2]],caps:[[4,3]],king:false});
 ok(!rPart.ok,'незавершённая серия принята быть не может');
 const full={from:[5,4],path:[[3,2],[1,0]],caps:[[4,3],[2,1]],king:false};
 const rFull=RL.makeMove(room,'w',full);
 ok(rFull.ok,'серия из двух взятий принята целиком');
 ok(room.board[1][0]==='w'&&room.board[5][4]===null&&room.board[3][2]===null,'белая шашка прошла по полям серии');
 ok(room.board[4][3]===null&&room.board[2][1]===null,'обе побитые шашки убраны');
 ok(count(room.board,'w')===2&&count(room.board,'b')===1,'на доске осталось 2 белых и 1 чёрная');
 ok(room.turn==='b'&&room.status==='playing','после серии ход чёрных, партия идёт');
}

section('Превращение в дамку');
{
 const room=freshRoom();
 const b=empty();b[1][0]='w';b[5][6]='b';
 room.board=b;
 const r=RL.makeMove(room,'w',{from:[1,0],path:[[0,1]],caps:[],king:true});
 ok(r.ok,'ход на последний ряд принят');
 ok(room.board[0][1]==='W','простая шашка стала дамкой');
 ok(room.last.king===true,'в последнем ходе отмечено превращение');
 ok(room.status==='playing','у чёрных ещё есть ходы');
}

section('Конец партии и счёт');
{
 // обычная победа: у чёрных не осталось ходов
 let room=freshRoom();
 let b=empty();b[2][1]='w';b[7][6]='b';
 room.board=b;
 let r=RL.makeMove(room,'w',{from:[2,1],path:[[1,0]],caps:[],king:false});
 ok(r.ok&&r.finished,'ход без ходов у соперника завершает партию');
 ok(room.status==='over'&&room.winner==='w','победили белые');
 ok(room.over==='Победили белые!','текст результата обычной партии');
 ok(room.wins.w===1&&room.wins.b===0,'победа записана в счёт');
 ok(!RL.makeMove(room,'b',{from:[7,6],path:[[6,5]],caps:[],king:false}).ok,'после конца партии ходы не принимаются');

 // поддавки: у чёрных не осталось ходов — они и победили
 room=freshRoom({gv:true});
 b=empty();b[2][1]='w';b[7][6]='b';
 room.board=b;
 r=RL.makeMove(room,'w',{from:[2,1],path:[[1,0]],caps:[],king:false});
 ok(r.ok&&r.finished,'в поддавках партия тоже завершается');
 ok(room.winner==='b','в поддавках побеждает тот, у кого не осталось ходов');
 ok(room.over==='Чёрные победили: первыми остались без хода','текст результата поддавков');
 ok(room.wins.b===1,'победа чёрных в поддавках записана');

 // ничья: 60-й ход без взятий и без хода простой шашкой
 room=freshRoom();
 b=empty();b[4][3]='W';b[0][5]='B';
 room.board=b;room.half=59;
 r=RL.makeMove(room,'w',{from:[4,3],path:[[5,2]],caps:[],king:true});
 ok(r.ok&&r.finished,'ход дамки на 60-м спокойном ходу завершает партию');
 ok(room.winner===null&&room.status==='over','ничья без победителя');
 ok(room.over==='Ничья: 60 ходов без взятий и без хода простой шашкой','текст ничьей');
 ok(room.wins.w===0&&room.wins.b===0,'ничья не меняет счёт');

 // сдача
 room=freshRoom();
 r=RL.resignRoom(room,'w');
 ok(r.ok&&room.status==='over'&&room.winner==='b','сдача белых приносит победу чёрным');
 ok(room.over==='Белые сдались. Победили чёрные!','текст сдачи');
 ok(room.wins.b===1,'победа за сдачу записана в счёт');
 ok(!RL.resignRoom(room,'b').ok,'после конца партии сдаться нельзя');
}

section('Реванш');
{
 const room=freshRoom();
 RL.resignRoom(room,'w'); // счёт: чёрные 1
 let r=RL.requestRematch(room,'w');
 ok(r.ok&&!r.started&&room.rematch.join(',')==='w'&&room.status==='over','одного согласия недостаточно');
 r=RL.cancelRematch(room,'w');
 ok(r.ok&&room.rematch.length===0,'предложение можно отменить');
 RL.requestRematch(room,'w');
 r=RL.requestRematch(room,'b');
 ok(r.ok&&r.started,'когда согласились оба — реванш начался');
 ok(room.status==='playing'&&room.winner===null&&room.over===null,'новая партия в игре');
 ok(room.turn==='w'&&room.moveNo===1&&room.rematch.length===0,'доска и ход сброшены');
 ok(count(room.board,'w')===12&&count(room.board,'b')===12,'начальная расстановка');
 ok(room.wins.b===1&&room.wins.w===0,'счёт комнаты после реванша сохраняется');
}

section('Проверка структуры хода');
{
 ok(RL.parseMove(null)===null,'null не ход');
 ok(RL.parseMove({})===null,'пустой объект не ход');
 ok(RL.parseMove({from:[8,0],path:[[0,1]],caps:[],king:false})===null,'координата вне доски');
 ok(RL.parseMove({from:[1,0],path:[],caps:[],king:false})===null,'пустой путь');
 ok(RL.parseMove({from:[1,0],path:[['x',1]],caps:[],king:false})===null,'нечисловая координата');
 ok(RL.parseMove({from:[1,0],path:[[0,1]],caps:[],king:false})!==null,'правильный ход разобран');
 ok(RL.parseMove({from:[1,0],path:[[0,1]],caps:[],king:false}).king===false,'king не булево → false');
}

section('Условия партии: без взятия, быстрая, без дамок');
{
 const b=empty();
 b[5][4]='w';b[4][3]='b';b[2][1]='b';b[6][7]='b';b[7][0]='w';
 // обычная комната: тихий ход при наличии взятия отклонён
 const strict=freshRoom();
 strict.board=b.map(r=>r.slice());
 const rStrict=RL.makeMove(strict,'w',{from:[7,0],path:[[6,1]],caps:[],king:false});
 ok(!rStrict.ok,'обычная комната: тихий ход при взятии отклонён');
 // комната «без обязательного взятия»: тихий ход разрешён
 const fc=RL.createRoom({code:'FREE',tokenW:'tw',freeCap:true});
 ok(RL.joinRoom(fc,'tb').ok,'вход в комнату «без обязательного взятия»');
 fc.board=b.map(r=>r.slice());
 const rFree=RL.makeMove(fc,'w',{from:[7,0],path:[[6,1]],caps:[],king:false});
 ok(rFree.ok&&fc.turn==='b','без обязательного взятия: тихий ход принят');
 ok(RL.publicState(fc).freeCap===true,'состояние комнаты сообщает условие без взятия');
}
{
 // быстрая партия: по 8 шашек; реванш сохраняет условие
 const room=RL.createRoom({code:'FAST',tokenW:'tw',fast:true});
 RL.joinRoom(room,'tb');
 const st=RL.publicState(room);
 ok(st.fast===true&&count(st.board,'w')===8&&count(st.board,'b')===8,'быстрая партия: в комнате по 8 шашек');
 RL.resignRoom(room,'w');
 RL.requestRematch(room,'w');
 const rm=RL.requestRematch(room,'b');
 ok(rm.ok&&rm.started&&room.fast===true&&count(room.board,'w')===8&&count(room.board,'b')===8,'реванш сохраняет быструю партию');
}
{
 // без дамок: превращения нет; реванш сохраняет условие
 const room=RL.createRoom({code:'NOKG',tokenW:'tw',noKings:true});
 RL.joinRoom(room,'tb');
 const b=empty();b[1][0]='w';b[5][6]='b';room.board=b;
 const r=RL.makeMove(room,'w',{from:[1,0],path:[[0,1]],caps:[],king:true});
 ok(r.ok,'без дамок: ход на последний ряд принят');
 ok(room.board[0][1]==='w','без дамок: шашка не превратилась в дамку');
 ok(RL.publicState(room).noKings===true,'состояние комнаты сообщает условие без дамок');
 RL.resignRoom(room,'w');
 RL.requestRematch(room,'w');
 RL.requestRematch(room,'b');
 ok(room.noKings===true,'реванш сохраняет условие без дамок');
}

/* ================= Часть 2. HTTP + SSE ================= */

async function httpJson(url,method='GET',body){
 const res=await fetch(url,{
  method,
  headers:body!==undefined?{'Content-Type':'application/json'}:undefined,
  body:body!==undefined?(typeof body==='string'?body:JSON.stringify(body)):undefined
 });
 let json=null;
 try{json=await res.json()}catch(e){}
 return {status:res.status,json,headers:res.headers};
}

function openSse(url){
 const ctrl=new AbortController();
 const events=[];
 let resolved;
 const ready=new Promise(r=>{resolved=r});
 (async()=>{
  let got=false;
  const done=v=>{if(!got){got=true;resolved(v)}};
  try{
   const res=await fetch(url,{signal:ctrl.signal});
   done({status:res.status,contentType:res.headers.get('content-type')||''});
   if(res.status!==200||!res.body)return;
   const reader=res.body.getReader(),dec=new TextDecoder();
   let buf='';
   while(true){
    const {done:d,value}=await reader.read();
    if(d)break;
    buf+=dec.decode(value,{stream:true});
    let idx;
    while((idx=buf.indexOf('\n\n'))>=0){
     const block=buf.slice(0,idx);
     buf=buf.slice(idx+2);
     let ev='message',data='';
     for(const line of block.split('\n')){
      if(line.startsWith('event:'))ev=line.slice(6).trim();
      else if(line.startsWith('data:'))data+=line.slice(5).trim();
     }
     if(data){try{events.push({event:ev,data:JSON.parse(data)})}catch(e){}}
    }
   }
  }catch(e){
   done({status:0,contentType:'',error:e});
  }
 })();
 async function wait(pred,timeout=5000){
  const start=Date.now();
  while(true){
   const f=events.find(pred);
   if(f)return f;
   if(Date.now()-start>timeout)throw new Error('Таймаут ожидания события SSE');
   await new Promise(r=>setTimeout(r,15));
  }
 }
 function close(){try{ctrl.abort()}catch(e){}}
 return {ready,events,wait,close};
}

(async()=>{
 const server=createServer();
 await new Promise((res,rej)=>{
  server.once('error',rej);
  server.listen(0,'127.0.0.1',res);
 });
 const base=`http://127.0.0.1:${server.address().port}`;
 try{
  section('HTTP: статика и защита');
  let r=await fetch(base+'/');
  let text=await r.text();
  ok(r.status===200&&text.includes('По сети')&&text.includes('js/net/net.js'),'главная страница отдаётся с сетевым режимом');
  r=await fetch(base+'/js/net/net.js');
  ok(r.status===200&&(await r.text()).includes('netInitMenu'),'скрипт net.js отдаётся');
  r=await fetch(base+'/css/style.css');
  ok(r.status===200,'стили отдаются');
  r=await fetch(base+'/server.js');
  ok(r.status===404,'server.js наружу не раздаётся');
  r=await fetch(base+'/tests/rules.test.js');
  ok(r.status===404,'тесты наружу не раздаются');
  r=await fetch(base+'/css/..%2fserver.js');
  ok(r.status===404,'выход из папки через %2f запрещён');
  r=await fetch(base+'/js/../../server.js');
  ok(r.status===404,'выход из папки через .. запрещён');
  r=await fetch(base+'/api/health');
  let j=await r.json();
  ok(r.status===200&&j.ok===true,'health отвечает');
  r=await fetch(base+'/api/rooms',{method:'POST',headers:{'Content-Type':'application/json'},body:'{плохо'});
  ok(r.status===400,'битый JSON → 400');
  r=await fetch(base+'/api/rooms',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pad:'x'.repeat(70000)})});
  ok(r.status===413,'слишком большое тело → 413');
  r=await fetch(base+'/api/rooms/ZZZZ/join',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  ok(r.status===404,'несуществующая комната → 404');

  // условия партии в API
  const cr=await httpJson(base+'/api/rooms','POST',{gv:false,freeCap:true,fast:true,noKings:true});
  ok(cr.status===201&&cr.json.state.freeCap===true&&cr.json.state.fast===true&&cr.json.state.noKings===true,'API: условия комнаты сохраняются');
  ok(cr.json.state.board.flat().filter(p=>p==='w').length===8&&cr.json.state.board.flat().filter(p=>p==='b').length===8,'API: быстрая партия — по 8 шашек');
  const cdel=await httpJson(`${base}/api/rooms/${cr.json.code}/delete`,'POST',{side:'w',token:cr.json.token});
  ok(cdel.status===200,'API: комната с условиями удаляется');

  section('HTTP + SSE: партия двух игроков');
  r=await httpJson(base+'/api/rooms','POST',{gv:false});
  ok(r.status===201&&r.json&&/^[A-Z0-9]{4}$/.test(r.json.code),'комната создана');
  ok(r.json.side==='w'&&typeof r.json.token==='string'&&r.json.token.length>=16,'создателю выданы сторона и токен');
  const code=r.json.code,tokenW=r.json.token;
  let st=r.json.state;
  ok(st.status==='waiting'&&st.moveNo===0,'новая комната ждёт второго игрока');
  ok(!('players' in st)&&!JSON.stringify(st).includes(tokenW),'состояние не выдаёт токен');

  const sseW=openSse(`${base}/api/rooms/${code}/events?side=w&token=${tokenW}`);
  const readyW=await sseW.ready;
  ok(readyW.status===200&&readyW.contentType.includes('text/event-stream'),'SSE создателя открыт');
  let ev=await sseW.wait(e=>e.event==='state'&&e.data.online&&e.data.online.w===true);
  ok(ev.data.status==='waiting','создатель получил состояние ожидания');

  const joinRes=await httpJson(`${base}/api/rooms/${code}/join`,'POST',{});
  ok(joinRes.status===200&&joinRes.json.side==='b'&&joinRes.json.state.status==='playing','второй игрок подключился');
  const tokenB=joinRes.json.token;
  ev=await sseW.wait(e=>e.event==='state'&&e.data.status==='playing');
  ok(ev.data.online.w===true,'создатель видит начало партии');

  const join2=await httpJson(`${base}/api/rooms/${code}/join`,'POST',{});
  ok(join2.status===409,'третьего игрока в комнату не пускают');

  let stRes=await httpJson(`${base}/api/rooms/${code}/state?side=w&token=nope`);
  ok(stRes.status===403,'чужой токен не пускают к состоянию');
  stRes=await httpJson(`${base}/api/rooms/${code}/state?side=w&token=${tokenW}`);
  ok(stRes.status===200&&stRes.json.state.status==='playing','свой токен получает состояние');
  const state0=stRes.json.state;

  const sseB=openSse(`${base}/api/rooms/${code}/events?side=b&token=${tokenB}`);
  const readyB=await sseB.ready;
  ok(readyB.status===200,'SSE гостя открыт');
  await sseB.wait(e=>e.event==='state');
  await sseW.wait(e=>e.event==='state'&&e.data.online&&e.data.online.b===true);

  const whiteMoves=RL.R.genMoves(state0.board,'w');
  ok(whiteMoves.length>0,'у белых есть ходы в начале партии');
  const mw=whiteMoves[0];
  let mvRes=await httpJson(`${base}/api/rooms/${code}/move`,'POST',{side:'b',token:tokenB,move:mv(mw)});
  ok(mvRes.status===400,'ход не своей стороны отклонён');
  mvRes=await httpJson(`${base}/api/rooms/${code}/move`,'POST',{side:'w',token:'bad',move:mv(mw)});
  ok(mvRes.status===403,'ход с чужим токеном отклонён');
  mvRes=await httpJson(`${base}/api/rooms/${code}/move`,'POST',{side:'w',token:tokenW,move:{from:[0,0],path:[[1,1]],caps:[],king:false}});
  ok(mvRes.status===400,'недопустимый ход отклонён сервером');
  mvRes=await httpJson(`${base}/api/rooms/${code}/move`,'POST',{side:'w',token:tokenW,move:mv(mw)});
  ok(mvRes.status===200,'правильный ход белых принят');
  ev=await sseW.wait(e=>e.data.moveNo===1);
  const st1=ev.data;
  ok(st1.turn==='b'&&st1.last&&st1.last.from[0]===mw.from[0]&&st1.last.path.length===mw.path.length,'состояние после хода белых');
  ev=await sseB.wait(e=>e.data.moveNo===1);
  ok(ev.data.board[st1.last.path[0][0]][st1.last.path[0][1]]==='w','гость увидел ход белых');

  const bm=RL.R.genMoves(st1.board,'b')[0];
  mvRes=await httpJson(`${base}/api/rooms/${code}/move`,'POST',{side:'b',token:tokenB,move:mv(bm)});
  ok(mvRes.status===200,'ход чёрных принят');
  ev=await sseW.wait(e=>e.data.moveNo===2);
  const st2=ev.data;
  ok(st2.turn==='w','очередь снова у белых');
  await sseB.wait(e=>e.data.moveNo===2);

  const rs=await httpJson(`${base}/api/rooms/${code}/resign`,'POST',{side:'b',token:tokenB});
  ok(rs.status===200,'сдача принята');
  ev=await sseW.wait(e=>e.data.status==='over');
  ok(ev.data.winner==='w'&&ev.data.over==='Чёрные сдались. Победили белые!','итог сдачи');
  ok(ev.data.wins.w===1&&ev.data.wins.b===0,'победа записана в счёт');
  await sseB.wait(e=>e.data.status==='over');
  mvRes=await httpJson(`${base}/api/rooms/${code}/move`,'POST',{side:'w',token:tokenW,move:mv(mw)});
  ok(mvRes.status===400,'после конца партии ходы не принимаются');

  const rm1=await httpJson(`${base}/api/rooms/${code}/rematch`,'POST',{side:'w',token:tokenW});
  ok(rm1.status===200&&rm1.json.started===false,'один игрок предложил реванш');
  ev=await sseB.wait(e=>e.data.rematch&&e.data.rematch.includes('w'));
  ok(ev.data.status==='over','пока второй не согласился, партия окончена');
  const rm2=await httpJson(`${base}/api/rooms/${code}/rematch`,'POST',{side:'b',token:tokenB});
  ok(rm2.status===200&&rm2.json.started===true,'второй согласился — реванш начался');
  ev=await sseW.wait(e=>e.data.status==='playing'&&e.data.moveNo===3);
  ok(ev.data.wins.w===1&&ev.data.turn==='w'&&ev.data.board.flat().filter(p=>p==='w').length===12,'новая партия со старым счётом');
  await sseB.wait(e=>e.data.moveNo===3);

  sseW.close();
  ev=await sseB.wait(e=>e.data.online&&e.data.online.w===false,5000);
  ok(ev.data.online.w===false,'соперник видит отключение');

  // удаление партии (комнаты)
  let delRes=await httpJson(`${base}/api/rooms/${code}/delete`,'POST',{side:'w',token:'bad'});
  ok(delRes.status===403,'удалить партию с чужим токеном нельзя');
  delRes=await httpJson(`${base}/api/rooms/${code}/delete`,'POST',{side:'b',token:tokenB});
  ok(delRes.status===200&&delRes.json.ok===true,'участник может удалить партию');
  ev=await sseB.wait(e=>e.event==='closed',5000);
  ok(ev.data.by==='b','второй игрок получил уведомление об удалении');
  stRes=await httpJson(`${base}/api/rooms/${code}/state?side=w&token=${tokenW}`);
  ok(stRes.status===404,'после удаления состояние комнаты недоступно');
  delRes=await httpJson(`${base}/api/rooms/${code}/delete`,'POST',{side:'b',token:tokenB});
  ok(delRes.status===404,'повторно удалить комнату нельзя');
  ok(server.rooms.has(code)===false,'комната удалена с сервера');
  sseB.close();
 }catch(e){
  fail++;
  console.log('  ПРОВАЛ: исключение в интеграционном тесте: '+((e&&e.stack)||e));
 }finally{
  if(server.closeAllConnections)server.closeAllConnections();
  await new Promise(res=>server.close(()=>res()));
 }
 console.log(`\n===== ${pass} проверок пройдено, ${fail} провалено =====`);
 process.exit(fail?1:0);
})();
