/* ===== Тесты шахмат: node tests/chess.test.js =====
   Правила (js/chess/rules.js) проверяются без браузера и без фреймворков:
   ходы, рокировка, взятие на проходе, превращение, шах/мат/пат, ничьи, perft.
   Позже сюда же добавлены проверки бота (js/chess/ai.js). */
'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const ROOT=path.join(__dirname,'..');

const ctx=vm.createContext({});
function load(file,tail=''){
 const src=fs.readFileSync(path.join(ROOT,file),'utf8');
 vm.runInContext(src+tail,ctx,{filename:file});
}
load('js/chess/rules.js',';globalThis.CH=CH;');
load('js/chess/ai.js',';globalThis.CHAI=CHAI;');
const CH=ctx.CH,CHAI=ctx.CHAI;

let pass=0,fail=0;
function ok(cond,msg){
 if(cond){pass++;return}
 fail++;console.log('  ПРОВАЛ: '+msg);
}
function section(t){console.log('\n== '+t)}
const eq=(a,b)=>!!a&&!!b&&a[0]===b[0]&&a[1]===b[1];
function sqr(s){return [8-(+s[1]),'abcdefgh'.indexOf(s[0])]}
function play(s,from,to,prom){
 const f=sqr(from),t=sqr(to);
 const m=CH.genMoves(s).find(x=>eq(x.from,f)&&eq(x.to,t)&&(!prom||x.prom===prom));
 if(!m)throw new Error(`Нет хода ${from}-${to}`);
 return CH.apply(s,m);
}
function perft(s,d){
 if(d===0)return 1;
 const ms=CH.genMoves(s);
 if(d===1)return ms.length;
 let n=0;
 for(const m of ms)n+=perft(CH.apply(s,m,{rep:false}),d-1);
 return n;
}

/* ================= Начальная позиция и perft ================= */
section('Начальная позиция');
{
 const s=CH.init();
 let pieces=0;
 for(const row of s.board)for(const p of row)if(p)pieces++;
 ok(pieces===32,'в начальной позиции 32 фигуры');
 ok(s.turn==='w','белые ходят первыми');
 ok(CH.key(s)===CH.key(CH.fromFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')),'начальный ключ совпадает с FEN');
 const ms=CH.genMoves(s);
 ok(ms.length===20,'у белых 20 первых ходов');
 ok(ms.filter(m=>m.prom).length===0,'в начале нет превращений');
 ok(!CH.inCheck(s),'в начале шаха нет');
 ok(!CH.result(s).over,'в начале партия не окончена');
}

section('Perft: начальная позиция');
{
 const s=CH.init();
 ok(perft(s,1)===20,'perft(1) = 20');
 ok(perft(s,2)===400,'perft(2) = 400');
 ok(perft(s,3)===8902,'perft(3) = 8902');
}

section('Perft: Kiwipete (рокировки, шах, связки)');
{
 const s=CH.fromFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
 ok(perft(s,1)===48,'perft(1) = 48');
 ok(perft(s,2)===2039,'perft(2) = 2039');
}

section('Perft: позиция с пешками и рокировками');
{
 const s=CH.fromFen('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1');
 ok(perft(s,1)===14,'perft(1) = 14');
 ok(perft(s,2)===191,'perft(2) = 191');
 ok(perft(s,3)===2812,'perft(3) = 2812');
}

/* ================= Рокировка ================= */
section('Рокировка');
{
 const s=CH.fromFen('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1');
 const ms=CH.genMoves(s);
 const oo=ms.find(m=>m.castle==='K'),ooo=ms.find(m=>m.castle==='Q');
 ok(!!oo&&eq(oo.from,sqr('e1'))&&eq(oo.to,sqr('g1')),'короткая рокировка разрешена');
 ok(!!ooo&&eq(ooo.from,sqr('e1'))&&eq(ooo.to,sqr('c1')),'длинная рокировка разрешена');
 const a=CH.apply(s,oo);
 ok(a.board[7][6]==='K'&&a.board[7][5]==='R'&&a.board[7][7]===null&&a.board[7][4]===null,'после O-O король на g1, ладья на f1');
 ok(!a.castling.wK&&!a.castling.wQ,'после рокировки права белых потеряны');
 const b=CH.apply(s,ooo);
 ok(b.board[7][2]==='K'&&b.board[7][3]==='R'&&b.board[7][0]===null,'после O-O-O король на c1, ладья на d1');

 const blocked=CH.fromFen('4k3/8/8/8/8/8/8/R3KB1R w KQ - 0 1');
 const bm=CH.genMoves(blocked);
 ok(!bm.some(m=>m.castle==='K'),'короткая рокировка запрещена, если путь занят');
 ok(bm.some(m=>m.castle==='Q'),'длинная рокировка при этом возможна');

 const attacked=CH.fromFen('4kr2/8/8/8/8/8/8/R3K2R w KQ - 0 1');
 const am=CH.genMoves(attacked);
 ok(!am.some(m=>m.castle==='K'),'нельзя рокироваться через атакованное поле f1');
 ok(am.some(m=>m.castle==='Q'),'длинная рокировка, не проходящая под боем, разрешена');

 const incheck=CH.fromFen('4r1k1/8/8/8/8/8/8/4K2R w K - 0 1');
 ok(!CH.genMoves(incheck).some(m=>m.castle==='K'),'из-под шаха рокировка запрещена');

 const moved=play(CH.fromFen('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1'),'h1','h2');
 ok(!moved.castling.wK&&moved.castling.wQ,'ход ладьёй h1 лишает права на короткую рокировку');

 const black=CH.fromFen('r3k2r/8/8/8/8/8/8/4K3 b kq - 0 1');
 const bms=CH.genMoves(black);
 ok(bms.some(m=>m.castle==='K'&&eq(m.to,sqr('g8'))),'чёрные могут рокироваться в короткую сторону');
 ok(bms.some(m=>m.castle==='Q'&&eq(m.to,sqr('c8'))),'чёрные могут рокироваться в длинную сторону');
}

/* ================= Взятие на проходе ================= */
section('Взятие на проходе');
{
 const s=CH.fromFen('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
 const ms=CH.genMoves(s);
 const ep=ms.find(m=>m.ep&&eq(m.from,sqr('e5'))&&eq(m.to,sqr('d6')));
 ok(!!ep,'взятие на проходе e5xd6 доступно');
 const a=CH.apply(s,ep);
 ok(a.board[2][3]==='P'&&a.board[3][3]===null&&a.board[3][4]===null,'пешка встала на d6, чёрная пешка d5 убрана');
 ok(a.turn==='b'&&a.ep===null,'после взятия ход перешёл чёрным, поле ep очищено');
 ok(a.half===0,'взятие обнуляет счётчик полуходов');

 const start=CH.fromFen('4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1');
 const dbl=play(start,'d7','d5');
 ok(dbl.ep&&eq(dbl.ep,sqr('d6')),'двойной ход пешки даёт поле для взятия на проходе');
 const cap=CH.genMoves(dbl).find(m=>m.ep&&eq(m.from,sqr('e5'))&&eq(m.to,sqr('d6')));
 ok(!!cap,'после d7-d5 белая пешка e5 может взять на проходе');
 const afterKing=play(dbl,'e1','f1');
 ok(afterKing.ep===null,'после любого другого хода право на взятие на проходе исчезает');
}

/* ================= Превращение ================= */
section('Превращение пешки');
{
 const s=CH.fromFen('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
 const ms=CH.genMoves(s).filter(m=>eq(m.from,sqr('a7'))&&eq(m.to,sqr('a8')));
 ok(ms.length===4,'у пешки на a7 четыре хода превращения');
 ok(['q','r','b','n'].every(q=>ms.some(m=>m.prom===q)),'доступны все четыре фигуры');
 const q=CH.apply(s,ms.find(m=>m.prom==='q'));
 ok(q.board[0][0]==='Q'&&q.half===0,'превращение в ферзя сбрасывает счётчик полуходов');
 const n=CH.apply(s,ms.find(m=>m.prom==='n'));
 ok(n.board[0][0]==='N','превращение в коня даёт коня');

 const capture=CH.fromFen('n2k4/1P6/8/8/8/8/8/4K3 w - - 0 1');
 const cm=CH.genMoves(capture).filter(m=>eq(m.from,sqr('b7'))&&eq(m.to,sqr('a8')));
 ok(cm.length===4&&cm.every(m=>m.capSq&&m.capPiece==='n'),'взятие с превращением учитывает побитую фигуру');
 const cr=CH.apply(capture,cm.find(m=>m.prom==='r'));
 ok(cr.board[0][0]==='R'&&cr.half===0,'превращение со взятием ставит выбранную фигуру');
}

/* ================= Шах, мат, пат, связка ================= */
section('Шах, мат, пат');
{
 let s=CH.init();
 s=play(s,'f2','f3');
 s=play(s,'e7','e5');
 s=play(s,'g2','g4');
 s=play(s,'d8','h4');
 ok(CH.inCheck(s),'детский мат: белый король под шахом');
 const r=CH.result(s);
 ok(r.over&&r.winner==='b'&&r.reason==='mate','мат чёрными распознан');
 ok(CH.genMoves(s).length===0,'у белых нет ходов при мате');

 const stale=CH.fromFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
 ok(!CH.inCheck(stale),'в позиции пата шаха нет');
 const rs=CH.result(stale);
 ok(rs.over&&rs.winner===null&&rs.reason==='stalemate','пат — ничья');

 const mate=CH.fromFen('7k/6Q1/6K1/8/8/8/8/8 b - - 0 1');
 ok(CH.inCheck(mate),'мат: король под шахом');
 const rm=CH.result(mate);
 ok(rm.over&&rm.winner==='w'&&rm.reason==='mate','мат белыми распознан');

 const pin=CH.fromFen('4r1k1/8/8/8/8/8/4B3/4K3 w - - 0 1');
 const pms=CH.genMoves(pin);
 ok(pms.filter(m=>m.piece==='B').length===0,'связанный слон не может уйти с линии шаха');
 ok(!CH.inCheck(pin),'при связанном слое шаха нет');
}

/* ================= Ничьи ================= */
section('Ничьи: 50 ходов, повторение, недостаточно материала');
{
 const fifty=CH.fromFen('4k3/8/8/8/8/8/8/4K2R w K - 100 1');
 const r50=CH.result(fifty);
 ok(r50.over&&r50.winner===null&&r50.reason==='fifty','правило 50 ходов даёт ничью');

 let rep=CH.init();
 const seq=[['g1','f3','g8','f6'],['f3','g1','f6','g8']];
 for(let i=0;i<2;i++)for(const [a,b,c,d] of seq){rep=play(rep,a,b);rep=play(rep,c,d)}
 const rr=CH.result(rep);
 ok(rr.over&&rr.winner===null&&rr.reason==='repetition','третий раз одна позиция — ничья по повторению');

 const mat=CH.fromFen('4k3/8/8/8/8/8/8/4KB2 w - - 0 1');
 const rmat=CH.result(mat);
 ok(rmat.over&&rmat.winner===null&&rmat.reason==='material','король и слон против короля — ничья по материалу');
 const rookMat=CH.fromFen('4k3/8/8/8/8/8/8/4KR2 w - - 0 1');
 ok(!CH.result(rookMat).over,'с ладьёй игра продолжается');
}

/* ================= Счётчик полуходов и клонирование ================= */
section('Счётчик полуходов');
{
 let s=CH.init();
 s=play(s,'e2','e4');
 ok(s.half===0,'ход пешкой сбрасывает счётчик');
 s=play(s,'e7','e5');
 s=play(s,'g1','f3');
 ok(s.half===1,'тихий ход конём увеличивает счётчик на 1');
 const c=CH.clone(s);
 c.board[0][0]=null;
 ok(s.board[0][0]==='r','clone не меняет исходную доску');
}

/* ================= Бот ================= */
section('Бот: легальные ходы и мат в один ход');
{
 const legal=(s,m)=>{const ms=CH.genMoves(s);return ms.find(x=>eq(x.from,m.from)&&eq(x.to,m.to)&&(x.prom||null)===(m.prom||null))||null};
 const s=CH.init();
 for(const lvl of [2,4,6]){
  const m=CHAI.bestMove(s,lvl);
  ok(!!m&&!!legal(s,m),`уровень ${lvl}: бот выбирает ход из разрешённых`);
 }
 // маг в один ход: Rd8#
 const matePos=CH.fromFen('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1');
 for(const lvl of [4,6]){
  const m=CHAI.bestMove(matePos,lvl);
  ok(!!m&&eq(m.from,sqr('d1'))&&eq(m.to,sqr('d8')),`уровень ${lvl}: бот находит мат в один ход Rd8#`);
 }
 // позиция после дебюта: бот не должен предлагать нелегальный ход
 let pos=play(CH.init(),'e2','e4');
 pos=play(pos,'e7','e5');
 pos=play(pos,'g1','f3');
 const m2=CHAI.bestMove(pos,4);
 ok(!!m2&&!!legal(pos,m2),'бот в дебютной позиции выбирает легальный ход');
}

if(fail){console.log(`\n===== ${pass} проверок пройдено, ${fail} провалено =====`);process.exit(1)}
else console.log(`\n===== ${pass} проверок пройдено, 0 провалено =====`);
