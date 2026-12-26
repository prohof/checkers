#!/usr/bin/env node
/* ===== Локальный сервер «Шашек» =====
   Запуск:  node server.js            (порт 8080, слушает всю локальную сеть)
            node server.js --port 9000
   Внешние зависимости не нужны — только встроенные модули Node.js.
   Сервер раздаёт файлы игры и держит комнаты для игры по сети (HTTP + SSE). */
'use strict';
const http=require('http');
const fs=require('fs');
const path=require('path');
const crypto=require('crypto');
const os=require('os');
const {spawn}=require('child_process');
const {
 createRoom,joinRoom,makeMove,resignRoom,requestRematch,cancelRematch,publicState,checkTimeout,SIDES
}=require('./server/room-logic.js');
const {version:VERSION}=require('./package.json');

const ROOT=__dirname;
const DEFAULT_PORT=8080;
const MAX_BODY=64*1024;
const ROOM_TTL=3*60*60*1000; // комнату без активности убираем через 3 часа
const CODE_ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // без похожих I, O, 0, 1
const MIME={
 '.html':'text/html; charset=utf-8',
 '.css':'text/css; charset=utf-8',
 '.js':'text/javascript; charset=utf-8',
 '.json':'application/json; charset=utf-8',
 '.svg':'image/svg+xml',
 '.png':'image/png',
 '.ico':'image/x-icon'
};

/* ---------- ответы ---------- */
function sendJson(res,status,obj){
 if(res.headersSent)return;
 const body=JSON.stringify(obj);
 res.writeHead(status,{
  'Content-Type':'application/json; charset=utf-8',
  'Content-Length':Buffer.byteLength(body),
  'Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff'
 });
 res.end(body);
}
function sendText(res,status,text){
 if(res.headersSent)return;
 const body=Buffer.from(text,'utf8');
 res.writeHead(status,{
  'Content-Type':'text/plain; charset=utf-8',
  'Content-Length':body.length,
  'Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff'
 });
 res.end(body);
}
function httpError(status,message){
 const e=new Error(message||'Ошибка запроса');
 e.status=status;
 e.expose=true;
 return e;
}
function readJson(req){
 return new Promise((resolve,reject)=>{
  const chunks=[];
  let size=0, tooBig=false;
  req.on('data',chunk=>{
   size+=chunk.length;
   if(size>MAX_BODY){tooBig=true;return}
   chunks.push(chunk);
  });
  req.on('end',()=>{
   if(tooBig){reject(httpError(413,'Слишком большой запрос'));return}
   if(!size){resolve({});return}
   try{
    const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    resolve(data&&typeof data==='object'&&!Array.isArray(data)?data:{});
   }catch(e){reject(httpError(400,'Некорректный JSON'))}
  });
  req.on('error',()=>reject(httpError(400,'Ошибка чтения запроса')));
 });
}

/* ---------- комнаты ---------- */
function makeCode(rooms){
 for(let i=0;i<50;i++){
  let code='';
  for(let j=0;j<4;j++)code+=CODE_ALPHABET[crypto.randomInt(0,CODE_ALPHABET.length)];
  if(!rooms.has(code))return code;
 }
 throw new Error('Не удалось подобрать код комнаты');
}
const newToken=()=>crypto.randomBytes(16).toString('hex');
function safeEqual(a,b){
 if(typeof a!=='string'||typeof b!=='string')return false;
 const ab=Buffer.from(a),bb=Buffer.from(b);
 if(ab.length!==bb.length)return false;
 return crypto.timingSafeEqual(ab,bb);
}
function authorized(room,side,token){
 return SIDES.includes(side)&&!!room.players[side]&&safeEqual(room.players[side],token);
}
function getRoom(rooms,code){
 return rooms.get(String(code||'').toUpperCase());
}
function sendEvent(res,data){
 try{res.write('event: state\ndata: '+JSON.stringify(data)+'\n\n')}catch(e){}
}
function broadcast(room){
 if(!room._clients||!room._clients.size)return;
 const state=publicState(room);
 for(const client of room._clients)sendEvent(client.res,state);
}

/* ---------- API ---------- */
async function handleApi(req,res,url,pathname,rooms){
 const method=req.method||'GET';

 if(pathname==='/api/health'){
  if(method!=='GET')throw httpError(405,'Метод не поддерживается');
  sendJson(res,200,{ok:true,version:VERSION});
  return;
 }

 if(pathname==='/api/rooms'){
  if(method!=='POST')throw httpError(405,'Метод не поддерживается');
  const body=await readJson(req);
  const code=makeCode(rooms);
  const tokenW=newToken();
  const room=createRoom({code,tokenW,game:body.game==='chess'?'chess':'checkers',timer:body.timer,gv:body.gv===true,freeCap:body.freeCap===true,fast:body.fast===true,noKings:body.noKings===true});
  rooms.set(code,room);
  sendJson(res,201,{code,side:'w',token:tokenW,state:publicState(room)});
  return;
 }

 let m=pathname.match(/^\/api\/rooms\/([A-Za-z0-9]{4})\/(join|move|resign|rematch|state|events|delete)$/);
 if(!m)throw httpError(404,'Не найдено');
 const code=m[1].toUpperCase(), action=m[2];
 const room=getRoom(rooms,code);
 if(!room)throw httpError(404,'Комната не найдена');

 if(action==='join'){
  if(method!=='POST')throw httpError(405,'Метод не поддерживается');
  const tokenB=newToken();
  const r=joinRoom(room,tokenB);
  if(!r.ok)throw httpError(409,r.error);
  room.updatedAt=Date.now();
  broadcast(room);
  sendJson(res,200,{code,side:'b',token:tokenB,state:publicState(room)});
  return;
 }

 if(action==='state'){
  if(method!=='GET')throw httpError(405,'Метод не поддерживается');
  const side=url.searchParams.get('side');
  const token=url.searchParams.get('token');
  if(!authorized(room,side,token))throw httpError(403,'Нет доступа к комнате');
  sendJson(res,200,{state:publicState(room)});
  return;
 }

 if(action==='events'){
  if(method!=='GET')throw httpError(405,'Метод не поддерживается');
  const side=url.searchParams.get('side');
  const token=url.searchParams.get('token');
  if(!authorized(room,side,token))throw httpError(403,'Нет доступа к комнате');
  res.writeHead(200,{
   'Content-Type':'text/event-stream; charset=utf-8',
   'Cache-Control':'no-cache, no-transform',
   'Connection':'keep-alive',
   'X-Accel-Buffering':'no',
   'X-Content-Type-Options':'nosniff'
  });
  res.write('retry: 2000\n\n');
  const client={res,side};
  room._clients.add(client);
  const wasOnline=room.online[side];
  room.online[side]=true;
  room.updatedAt=Date.now();
  sendEvent(res,publicState(room));
  if(!wasOnline)broadcast(room);
  const ping=setInterval(()=>{try{res.write(': ping\n\n')}catch(e){}},20000);
  if(ping.unref)ping.unref();
  let closed=false;
  const cleanup=()=>{
   if(closed)return;
   closed=true;
   clearInterval(ping);
   room._clients.delete(client);
   const stillOnline=[...room._clients].some(c=>c.side===side);
   if(!stillOnline){
    room.online[side]=false;
    room.updatedAt=Date.now();
    broadcast(room);
   }
  };
  res.on('close',cleanup);
  res.on('error',cleanup);
  return;
 }

 // move / resign / rematch / delete — изменяют состояние, нужен токен стороны
 if(method!=='POST')throw httpError(405,'Метод не поддерживается');
 const body=await readJson(req);
 const side=body.side, token=body.token;
 if(!authorized(room,side,token))throw httpError(403,'Нет доступа к комнате');

 if(action==='delete'){
  // удаляем комнату: обоим игрокам отправляем событие closed и закрываем их потоки
  for(const client of room._clients){
   try{
    client.res.write('event: closed\ndata: '+JSON.stringify({by:side})+'\n\n');
    client.res.end();
   }catch(e){}
  }
  room._clients.clear();
  room.online.w=false;room.online.b=false;
  rooms.delete(code);
  sendJson(res,200,{ok:true});
  return;
 }
 if(action==='move'){
  const r=makeMove(room,side,body.move);
  if(!r.ok)throw httpError(400,r.error);
  broadcast(room);
  sendJson(res,200,{ok:true});
  return;
 }
 if(action==='resign'){
  const r=resignRoom(room,side);
  if(!r.ok)throw httpError(400,r.error);
  broadcast(room);
  sendJson(res,200,{ok:true});
  return;
 }
 if(action==='rematch'){
  const r=body.cancel===true?cancelRematch(room,side):requestRematch(room,side);
  if(!r.ok)throw httpError(400,r.error);
  broadcast(room);
  sendJson(res,200,{ok:true,started:!!r.started});
  return;
 }
 throw httpError(404,'Не найдено');
}

/* ---------- статика ---------- */
function resolveStatic(pathname){
 if(pathname==='/'||pathname==='/index.html')return path.join(ROOT,'index.html');
 if(!pathname.startsWith('/css/')&&!pathname.startsWith('/js/'))return null;
 const rel=pathname.slice(1).replace(/\\/g,'/');
 if(rel.includes('\0'))return null;
 const base=path.resolve(ROOT,rel.startsWith('css/')?'css':'js');
 const full=path.resolve(ROOT,rel);
 if(full!==base&&!full.startsWith(base+path.sep))return null; // защита от выхода из папки
 return full;
}
function serveStatic(req,res,pathname){
 if(req.method!=='GET'&&req.method!=='HEAD'){sendText(res,405,'Метод не поддерживается');return}
 const file=resolveStatic(pathname);
 if(!file){sendText(res,404,'Не найдено');return}
 let stat;
 try{stat=fs.statSync(file)}catch(e){sendText(res,404,'Не найдено');return}
 if(!stat.isFile()){sendText(res,404,'Не найдено');return}
 const type=MIME[path.extname(file).toLowerCase()]||'application/octet-stream';
 res.writeHead(200,{
  'Content-Type':type,
  'Content-Length':stat.size,
  'Cache-Control':'no-cache',
  'X-Content-Type-Options':'nosniff'
 });
 if(req.method==='HEAD'){res.end();return}
 const stream=fs.createReadStream(file);
 stream.on('error',()=>{try{res.destroy()}catch(e){}});
 stream.pipe(res);
}

/* ---------- маршрутизация ---------- */
async function handleRequest(req,res,rooms){
 let url,pathname;
 try{
  url=new URL(req.url||'/','http://localhost');
  pathname=decodeURIComponent(url.pathname);
 }catch(e){sendText(res,400,'Некорректный адрес');return}
 if(pathname==='/api'||pathname.startsWith('/api/')){await handleApi(req,res,url,pathname,rooms);return}
 serveStatic(req,res,pathname);
}

function createServer(options={}){
 const rooms=options.rooms||new Map();
 const server=http.createServer((req,res)=>{
  handleRequest(req,res,rooms).catch(err=>{
   const status=err&&err.status?err.status:500;
   const message=err&&err.expose?err.message:'Ошибка сервера';
   if(status===500)console.error('Ошибка запроса:',err&&err.message);
   if(!res.headersSent)sendJson(res,status,{error:message});
   else {try{res.end()}catch(e){}}
  });
 });
 server.rooms=rooms;
 // проверяем часы партий: если у кого-то упал флажок — завершаем и рассылаем состояние
 const timeoutTimer=setInterval(()=>{
  const now=Date.now();
  for(const room of rooms.values()){
   if(checkTimeout(room,now)){try{broadcast(room)}catch(e){}}
  }
 },500);
 if(timeoutTimer.unref)timeoutTimer.unref();
 server.on('close',()=>clearInterval(timeoutTimer));
 return server;
}

/* ---------- запуск ---------- */
function lanAddresses(){
 const out=[];
 let ifaces={};
 try{ifaces=os.networkInterfaces()}catch(e){}
 for(const list of Object.values(ifaces)){
  for(const a of list||[]){
   if(a&&a.family==='IPv4'&&!a.internal&&!String(a.address).startsWith('169.254.'))out.push(a.address);
  }
 }
 return [...new Set(out)];
}

function parseArgs(argv){
 let port=Number(process.env.PORT)||DEFAULT_PORT;
 let host=process.env.HOST||'0.0.0.0';
 let help=false;
 let open=false;
 for(let i=0;i<argv.length;i++){
  const a=argv[i];
  if(a==='--port'||a==='-p'){port=Number(argv[++i])}
  else if(a.startsWith('--port=')){port=Number(a.slice(7))}
  else if(a==='--host'){host=argv[++i]||host}
  else if(a.startsWith('--host=')){host=a.slice(7)}
  else if(a==='--open'){open=true}
  else if(a==='--help'||a==='-h'){help=true}
 }
 return {port,host,help,open};
}

/** Открывает адрес в браузере по умолчанию после успешного старта сервера. */
function openBrowser(url){
 try{
  const isWin=process.platform==='win32';
  const cmd=isWin?'cmd':(process.platform==='darwin'?'open':'xdg-open');
  const args=isWin?['/c','start','',url]:[url];
  const child=spawn(cmd,args,{detached:true,stdio:'ignore'});
  child.on('error',()=>{});
  child.unref();
 }catch(e){}
}

function printHelp(){
 console.log(`Шашки v${VERSION} — локальный сервер для игры по сети.\n\n`+
  'Запуск:  node server.js [--port 8080] [--host 0.0.0.0] [--open]\n\n'+
  '  --port, -p  порт (по умолчанию 8080 или переменная PORT)\n'+
  '  --host      адрес прослушивания (по умолчанию 0.0.0.0 — вся локальная сеть)\n'+
  '  --open      открыть игру в браузере после запуска сервера\n\n'+
  'После запуска откройте показанный адрес на своём компьютере, создайте комнату\n'+
  'в разделе «По сети» и откройте ссылку или введите код на втором компьютере.\n'+
  'На Windows можно просто запустить start-server.bat двойным кликом.');
}

function main(){
 const {port,host,help,open}=parseArgs(process.argv.slice(2));
 if(help){printHelp();return}
 if(!Number.isInteger(port)||port<1||port>65535){
  console.error('Неверный порт. Укажите число от 1 до 65535, например: node server.js --port 8080');
  process.exitCode=1;
  return;
 }
 const server=createServer();
 const rooms=server.rooms;
 server.on('error',err=>{
  if(err&&err.code==='EADDRINUSE'){
   console.error(`Порт ${port} уже занят. Запустите на другом порту: node server.js --port ${port+1}`);
  }else if(err&&err.code==='EACCES'){
   console.error(`Нет доступа к порту ${port}. Попробуйте порт больше 1024.`);
  }else{
   console.error('Не удалось запустить сервер:',err&&err.message);
  }
  process.exitCode=1;
 });
 server.listen(port,host,()=>{
  const actual=server.address().port;
  console.log(`Шашки v${VERSION} — локальный сервер запущен.`);
  console.log(`  На этом компьютере: http://localhost:${actual}`);
  const ips=lanAddresses();
  if(ips.length){
   console.log('  На других компьютерах в этой же сети откройте:');
   for(const ip of ips)console.log(`    http://${ip}:${actual}`);
  }else{
   console.log('  Локальная сеть не найдена — проверьте подключение к Wi-Fi или кабелю.');
  }
  console.log('  Остановить сервер: Ctrl+C');
  if(open)openBrowser(`http://localhost:${actual}`);
 });

 const cleanupTimer=setInterval(()=>{
  const now=Date.now();
  for(const [code,room] of rooms){
   if(room._clients&&room._clients.size)continue;
   if(now-room.updatedAt>ROOM_TTL)rooms.delete(code);
  }
 },10*60*1000);
 if(cleanupTimer.unref)cleanupTimer.unref();

 let stopping=false;
 const stop=()=>{
  if(stopping)return;
  stopping=true;
  clearInterval(cleanupTimer);
  for(const room of rooms.values()){
   if(!room._clients)continue;
   for(const client of room._clients){try{client.res.end()}catch(e){}}
   room._clients.clear();
  }
  server.close(()=>process.exit(0));
  setTimeout(()=>process.exit(0),1500).unref();
 };
 process.on('SIGINT',stop);
 process.on('SIGTERM',stop);
}

if(require.main===module)main();

module.exports={createServer,lanAddresses};
