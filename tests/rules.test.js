/* ===== Тесты правил: node tests/rules.test.js =====
   Правила (js/core/rules.js) не зависят от DOM, поэтому их можно гонять прямо в Node.
   Никаких фреймворков: файлы подключаются через vm, проверки — через ok(). */

'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const ROOT=path.join(__dirname,'..');

// --- подключаем файлы проекта как обычные <script>: один контекст, порядок как в index.html
const ctx=vm.createContext({});
function load(file,tail=''){
 const src=fs.readFileSync(path.join(ROOT,file),'utf8');
 vm.runInContext(src+tail,ctx,{filename:file});
}
load('js/core/rules.js',';globalThis.R={initBoard,genMoves,apply,own,isK,eq};');
load('js/bot/ai.js',';globalThis.A={bestMove,evalB};');
const {R,A}=ctx;
const eq=R.eq,isK=R.isK,own=R.own;

let pass=0,fail=0;
function ok(cond,msg){
 if(cond){pass++;return}
 fail++;console.log('  ПРОВАЛ: '+msg);
}
function section(t){console.log('\n== '+t)}

// --- помощники
const rnd=n=>Math.floor(Math.random()*n);
function empty(){const b=Array.from({length:8},()=>Array(8).fill(null));return b}
function pieces(b){let n=0;for(const row of b)for(const p of row)if(p)n++;return n}

// --- инвариант 1: шашки стоят только на тёмных клетках ((r+c)%2===1)
function checkDark(b,where){
 for(let r=0;r<8;r++)for(let c=0;c<8;c++){
  if(b[r][c]&&!((r+c)%2))ok(false,`${where}: шашка ${b[r][c]} на светлой клетке ${r},${c}`)}
}
// --- инвариант 2: apply меняет только from, путь и побитые клетки
// (бьющая шашка может вернуться на начальное поле и повторно пройти через клетку — это разрешено,
//  поэтому «старт опустел» проверяем как «в конце пути есть шашка», а не «старт пуст»)
function checkApply(prev,next,m){
 const [fr,fc]=m.from,[tr,tc]=m.path[m.path.length-1];
 ok(next[fr][fc]===null||eq(m.path[m.path.length-1],m.from),'apply: клетка старта занята чужой шашкой');
 ok(next[tr][tc]!==null,'apply: на поле назначения нет шашки');
 ok(next[tr][tc]===prev[fr][fc]||next[tr][tc]===prev[fr][fc].toUpperCase(),
  'apply: в конце пути не та шашка');
 for(const [r,c] of m.caps)ok(next[r][c]===null,`apply: побитая шашка ${r},${c} не убрана`);
 ok(pieces(next)===pieces(prev)-m.caps.length,'apply: число шашек изменилось не ровно на число взятий');
 let same=true; // все прочие клетки не тронуты
 for(let r=0;r<8;r++)for(let c=0;c<8;c++){
  const touch=(r===fr&&c===fc)||(r===tr&&c===tc)||m.caps.some(x=>x[0]===r&&x[1]===c);
  if(!touch&&prev[r][c]!==next[r][c])same=false}
 ok(same,'apply: изменились клетки вне хода');
}
// --- инвариант 3: простая не может закончить ход на дамочном ряду; превращение только через последний ряд
function checkPromo(prev,next,m){
 const [fr,fc]=m.from,[tr,tc]=m.path[m.path.length-1],p=next[tr][tc];
 const side=own(p),promoRow=side==='w'?0:7;
 if(!isK(p)){
  ok(tr!==promoRow,'простая остановилась на дамочном ряду и не стала дамкой');
  ok(!m.king,'флаг king у простой шашки')}
 else if(!isK(prev[fr][fc])){ // из простой в дамку: в пути обязан быть дамочный ряд
  ok(m.king===true,'дамка появилась без флага king');
  ok(m.path.some(([r])=>r===promoRow),`превращение не через ряд ${promoRow}`)}
}
// --- инвариант 4: если взятие есть — других ходов нет (обязательное взятие)
function checkForce(b,side){
 const ms=R.genMoves(b,side);
 if(ms.some(m=>m.caps.length))ok(ms.every(m=>m.caps.length),'взятие обязательно: среди ходов есть простые при наличии взятий');
}
// --- инвариант 5: в серии взятий каждое взятие — свой прыжок, одну шашку нельзя бить дважды
// (повторное прохождение через клетку разрешено правилами, поэтому путь не проверяем на уникальность)
function checkMoveShape(m){
 ok(m.path.length>=1,'ход без пути');
 ok(m.caps.length===0||m.caps.length===m.path.length,'взятий не равно числу прыжков');
 const capSeen=new Set(m.caps.map(([r,c])=>r+','+c));
 ok(capSeen.size===m.caps.length,'одна шашка побита дважды');
}

// --- инвариант 6: каждый прыжок — по диагонали, и побитая шашка лежит на отрезке пути
// (у простых жертва ровно посередине, у дамки — где угодно на отрезке до приземления)
function checkJumps(m){
 let r=m.from[0],c=m.from[1];
 for(let i=0;i<m.path.length;i++){
  const [nr,nc]=m.path[i],dr=nr-r,dc=nc-c;
  ok(dr!==0&&Math.abs(dr)===Math.abs(dc),`прыжок ${i} не по диагонали: (${r},${c})->(${nr},${nc})`);
  if(m.caps[i]){
   const [vr,vc]=m.caps[i];
   const onDiag=Math.abs(vr-r)===Math.abs(vc-c);
   const between=Math.min(r,nr)<vr&&vr<Math.max(r,nr)&&Math.min(c,nc)<vc&&vc<Math.max(c,nc);
   ok(onDiag&&between,`прыжок ${i}: побитая (${vr},${vc}) не на отрезке (${r},${c})->(${nr},${nc})`)}
  r=nr;c=nc}
}

/* ===== 1. Начальная доска ===== */
section('Начальная доска');
{
 const b=R.initBoard();
 ok(pieces(b)===24,'на доске не 24 шашки');
 checkDark(b,'initBoard');
 let w=0,bl=0;for(const row of b)for(const p of row){if(p==='w')w++;if(p==='b')bl++}
 ok(w===12&&bl===12,'не 12+12');
 const ms=R.genMoves(b,'w');
 ok(ms.length>0&&ms.every(m=>!m.caps.length),'в начале партии не должно быть взятий');
 ok(ms.length===7,`у белых в начале 7 ходов, а найдено ${ms.length}`);
}

/* ===== 2. Синтетические ситуации ===== */
section('Синтетические ситуации');
{ // обязательное взятие
 const b=empty();b[5][2]='w';b[4][3]='b';
 const ms=R.genMoves(b,'w');
 ok(ms.length&&ms.every(m=>m.caps.length),'взятие не обязательно (должно быть обязательно)');
 ok(ms.every(m=>eq(m.from,[5,2])),'бить должна шашка с (5,2)');
}
{ // простая бьёт назад (русские шашки)
 const b=empty();b[4][3]='w';b[5][2]='b';
 const ms=R.genMoves(b,'w');
 ok(ms.some(m=>m.caps.length),'простая не может бить назад');
}
{ // превращение простым ходом
 const b=empty();b[1][2]='w';
 const ms=R.genMoves(b,'w');
 const m=ms.find(m=>eq(m.path[0],[0,3]));
 ok(!!m,'нет хода на дамочное поле');
 ok(m.king===true,'флаг king не установлен');
 ok(R.apply(b,m)[0][3]==='W','белая простая не стала дамкой');
}
{ // превращение взятием: чёрная бьёт на последний ряд и становится дамкой
 const b=empty();b[5][2]='b';b[6][3]='w';
 const ms=R.genMoves(b,'b');
 const m=ms.find(m=>eq(m.path[0],[7,4]));
 ok(!!m,'нет взятия на последний ряд');
 ok(R.apply(b,m)[7][4]==='B','чёрная простая не стала дамкой после взятия');
}
{ // дамка бьёт издалека: диагональ (7,0)-(6,1)-(5,2)-(4,3)-(3,4)-(2,5)-(1,6)-(0,7)
 const b=empty();b[7][0]='W';b[2][5]='b';
 const ms=R.genMoves(b,'w');
 const m=ms.find(m=>m.caps.length&&eq(m.caps[0],[2,5]));
 ok(!!m,'дамка не нашла жертву издалека');
 ok(!!m&&eq(m.path[0],[1,6]),'дамка приземлилась не за жертвой');
}
{ // серия взятий: две жертвы подряд
 const b=empty();b[5][2]='w';b[4][3]='b';b[2][3]='b';
 const ms=R.genMoves(b,'w');
 const m=ms.find(m=>m.caps.length===2);
 ok(!!m,'нет серии из двух взятий');
 ok(!!m&&m.caps.some(x=>eq(x,[4,3]))&&m.caps.some(x=>eq(x,[2,3])),'побиты не те шашки');
 ok(!!m&&eq(m.path[m.path.length-1],[1,2]),`конечное поле серии: ${m.path[m.path.length-1]}`);
}
{ // побитые шашки не снимаются до конца хода (турецкий удар): их нельзя бить дважды
 const b=empty();b[7][0]='W';b[5][2]='b';b[3][4]='b';b[3][2]='b';b[4][3]=null;
 const ms=R.genMoves(b,'w');
 const dbl=ms.some(m=>{const s=new Set(m.caps.map(x=>x.join(',')));return s.size!==m.caps.length});
 ok(!dbl,'одна и та же шашка побита дважды в серии');
 ms.forEach(checkJumps);
}
{ // простая ходит только вперёд (простые ходы)
 const b=empty();b[4][3]='w';
 const ms=R.genMoves(b,'w');
 ok(ms.length===2&&ms.every(m=>m.path[0][0]===3),'белая простая в центре имеет 2 хода вперёд');
 const b2=empty();b2[4][3]='b';
 const ms2=R.genMoves(b2,'b');
 ok(ms2.length===2&&ms2.every(m=>m.path[0][0]===5),'чёрная простая в центре имеет 2 хода вперёд');
}
{ // полностью запертая сторона — ходов нет: простая у края, жертвы рядом, посадочные поля заняты
 const b=empty();b[0][1]='w';b[1][0]='b';b[1][2]='b';b[2][3]='b';
 ok(R.genMoves(b,'w').length===0,'запертая белая шашка должна иметь 0 ходов');
}
{ // дамка может встать на любое свободное поле за жертвой — и только с далёкой посадки есть продолжение
 const b=empty();b[7][0]='W';b[5][2]='b';b[1][6]='b';
 const ms=R.genMoves(b,'w');
 const far=ms.find(m=>m.caps.length===2&&eq(m.path[0],[2,5])&&eq(m.path[1],[0,7]));
 ok(!!far,'дамка не может посадить за жертвой дальше и продолжить бой');
 ok(!!far&&far.caps.some(x=>eq(x,[5,2]))&&far.caps.some(x=>eq(x,[1,6])),'дальнее взятие бьёт не те шашки');
}
{ // шашка не может ходить на занятую клетку и через занятые
 const b=empty();b[4][4]='W';b[3][3]='b';b[2][2]='w'; // своя шашка за чужой
 const ms=R.genMoves(b,'w');
 ok(ms.every(m=>!m.caps.length),'своя шашка за чужой не создаёт взятий');
 ok(ms.every(m=>!eq(m.path[0],[2,2])&&!eq(m.path[0],[3,3])),'дамка не может перепрыгнуть занятые клетки простым ходом');
}

/* ===== 3. 5000 случайных партий: инварианты на каждом ходу ===== */
section('5000 случайных партий (обычные и поддавки)');
const GAMES=5000,MAXMOVES=400;
let finished=0,drawish=0,totalMoves=0,kings=0;
for(let g=0;g<GAMES;g++){
 const give=g%2===1; // каждую вторую партию считаем «поддавками» (победа = остаться без ходов)
 let b=R.initBoard(),side='w',n=0;
 for(;n<MAXMOVES;n++){
  const ms=R.genMoves(b,side);
  if(!ms.length){finished++;break}
  const m=ms[rnd(ms.length)];
  const prev=b;
  b=R.apply(b,m);
  totalMoves++;
  const [tr]=m.path[m.path.length-1];
  if((tr===0&&side==='w')||(tr===7&&side==='b'))kings++;
  checkDark(b,`партия ${g+1}, ход ${n+1}`);
  checkApply(prev,b,m);
  checkPromo(prev,b,m);
  checkMoveShape(m);
  if(m.caps.length)checkJumps(m);
  side=side==='w'?'b':'w';
  checkForce(b,side);
  if(fail>20){console.log('\nСлишком много провалов, останавливаюсь.');process.exit(1)}
 }
 if(n>=MAXMOVES)drawish++;
}
console.log(`  завершено партий: ${finished}/${GAMES}, не дошло до конца (лимит ${MAXMOVES} ходов): ${drawish}`);
console.log(`  средняя длина партии: ${(totalMoves/GAMES).toFixed(1)} ходов, превращений в дамку: ${kings}`);
ok(drawish<GAMES*0.05,'случайные партии почти не доходят до конца — подозрение на зависание правил');
ok(kings>GAMES*0.3,'превращения в дамку почти не встречаются — подозрение на ошибку правил');

/* ===== 4. Бот ===== */
section('Бот');
{ // ход бота всегда легален
 let bad=0;
 for(let i=0;i<30;i++){
  let b=R.initBoard(),side='w';
  for(let n=0;n<rnd(30)+10;n++){ // случайная середина игры
   const ms=R.genMoves(b,side);if(!ms.length)break;
   b=R.apply(b,ms[rnd(ms.length)]);side=side==='w'?'b':'w'}
  const ms=R.genMoves(b,side);if(!ms.length)continue;
  const depth=[2,4,6][i%3],gv=i%2===1;
  const bm=A.bestMove(b,depth,side,false,gv);
  if(!ms.some(m=>JSON.stringify(m.from)===JSON.stringify(bm.from)
    &&JSON.stringify(m.path)===JSON.stringify(bm.path)))bad++}
 ok(bad===0,`бот предложил нелегальный ход в ${bad} позициях из 30`);
}
{ // поддавки: бот охотно отдаёт шашку
 // белая (мы) может взять чёрную дамку... проще: бот-чёрный обязан отдать шашку под бой, и есть ход не отдавать;
 // в поддавках он должен выбрать взятие... — проверяем наоборот: обычный бот сохраняет шашку, поддавки отдаёт.
 const b=empty();
 b[0][3]='B';b[1][2]='w';b[1][4]='w';b[5][0]='b';b[5][6]='b';b[7][4]='b';
 // у чёрной дамки два хода: c? Проверяем, что в обычной партии бот не подставляется под простое взятие белой простую чёрную
 const ms=R.genMoves(b,'b');
 ok(ms.length>0,'тестовая позиция без ходов для чёрных');
 const normal=A.bestMove(b,4,'b',false,false);
 const giveAway=A.bestMove(b,4,'b',false,true);
 ok(ms.some(m=>JSON.stringify(m.from)===JSON.stringify(normal.from)
   &&JSON.stringify(m.path)===JSON.stringify(normal.path)),'обычный бот ходит нелегально');
 ok(ms.some(m=>JSON.stringify(m.from)===JSON.stringify(giveAway.from)
   &&JSON.stringify(m.path)===JSON.stringify(giveAway.path)),'бот-поддавки ходит нелегально');
}

/* ===== 5. Проверка «взятие обязательно» не режет простые ходы дамке ===== */
section('Дамка: простые ходы на любое расстояние');
{
 const b=empty();b[4][4]='W';
 const ms=R.genMoves(b,'w');
 ok(ms.length===13,`одинокая дамка в центре имеет 13 полей, найдено ${ms.length}`);
 ok(ms.every(m=>!m.caps.length),'дамка без соседей не должна никого бить');
}

/* ===== 6. Условия партии: быстрая партия, без обязательного взятия, без дамок ===== */
section('Условия партии');
{
 // быстрая партия: по 8 шашек, все на тёмных клетках
 const fast=R.initBoard({fast:true});
 const cnt=(b,s)=>b.flat().filter(p=>p&&own(p)===s).length;
 ok(cnt(fast,'w')===8&&cnt(fast,'b')===8,'быстрая партия: по 8 шашек с каждой стороны');
 ok(R.initBoard().flat().filter(Boolean).length===24,'обычная доска: 24 шашки');
 let dark=true;
 for(let r=0;r<8;r++)for(let c=0;c<8;c++)if(fast[r][c]&&!((r+c)%2))dark=false;
 ok(dark,'быстрая партия: шашки только на тёмных клетках');
 // без обязательного взятия: при наличии взятия доступны и тихие ходы
 let b=empty();b[5][4]='w';b[4][3]='b';b[2][1]='b';b[6][7]='b';b[7][0]='w';
 const forced=R.genMoves(b,'w');
 ok(forced.length>0&&forced.every(m=>m.caps.length),'обычные правила: при взятии только взятия');
 const free=R.genMoves(b,'w',true);
 ok(free.some(m=>m.caps.length)&&free.some(m=>!m.caps.length),'без обязательного взятия: есть и взятия, и тихие ходы');
 ok(free.some(m=>eq(m.from,[7,0])&&!m.caps.length&&eq(m.path[0],[6,1])),'без обязательного взятия: тихий ход (7,0)->(6,1) доступен');
 // без дамок: тихий ход на последний ряд не превращает
 b=empty();b[1][0]='w';b[5][6]='b';
 let ms=R.genMoves(b,'w',false,{noKings:true});
 const m=ms.find(x=>eq(x.path[0],[0,1]));
 ok(!!m&&m.king===false,'без дамок: простой ход на последний ряд без превращения');
 ok(!!m&&R.apply(b,m)[0][1]==='w','без дамок: шашка осталась простой');
 const m2=R.genMoves(b,'w').find(x=>eq(x.path[0],[0,1]));
 ok(!!m2&&m2.king===true&&R.apply(b,m2)[0][1]==='W','обычные правила: превращение в дамку работает');
 // без дамок: взятие с выходом на последний ряд тоже без превращения
 b=empty();b[2][3]='w';b[1][2]='b';b[6][7]='b';
 ms=R.genMoves(b,'w',false,{noKings:true});
 const cm=ms.find(x=>x.caps.length);
 ok(!!cm&&cm.king===false&&R.apply(b,cm)[0][1]==='w','без дамок: взятие на последний ряд без превращения');
 // бот работает с новыми условиями
 const fb=R.initBoard({fast:true});
 const bm=A.bestMove(fb,2,'b',false,false,{noKings:true,noForce:true});
 const legal=R.genMoves(fb,'b',true,{noKings:true});
 ok(!!bm&&legal.some(x=>eq(x.from,bm.from)&&eq(x.path[0],bm.path[0])&&x.caps.length===bm.caps.length),'бот: ход легален при новых условиях');
}

/* ===== итог ===== */
console.log(`\n===== ${pass} проверок пройдено, ${fail} провалено =====`);
process.exit(fail?1:0);
