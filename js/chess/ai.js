/* ===== Шахматы: бот =====
   Неглубокий поиск с альфа-бета отсечением, оценкой материала и позиции,
   доигрыванием взятий (quiescence) и ограничением времени.
   Уровни из меню: 2 — лёгкий, 4 — средний, 6 — сложный. */
const CHAI=(function(){
 const VAL={p:100,n:320,b:330,r:500,q:900,k:20000};
 const MATE=100000;
 const INF=1e9;
 let nodes=0,deadline=0,aborted=false;

 function sideSign(side){return side==='w'?1:-1}
 function center(rr,c){
  // 6 в центре, 0 в углу — одинаково для обеих сторон после зеркалирования
  return 7-(Math.abs(rr*2-7)+Math.abs(c*2-7))/2;
 }
 /** Оценка позиции в сантипешках с точки зрения белых. */
 function evaluateWhite(s){
  let score=0;
  const b=s.board;
  let wb=0,bb=0;
  for(let r=0;r<8;r++)for(let c=0;c<8;c++){
   const p=b[r][c];
   if(!p)continue;
   const side=CH.own(p),t=CH.ptype(p);
   const rr=side==='w'?r:7-r;
   let v=VAL[t];
   if(t==='p'){
    v+=(6-rr)*8+center(rr,c)*2;
   }else if(t==='n'||t==='b'){
    v+=center(rr,c)*6;
    if(t==='b'){if(side==='w')wb++;else bb++}
   }else if(t==='r'||t==='q'){
    v+=center(rr,c)*2;
   }else if(t==='k'){
    // король в дебюте лучше в углу/на своей стороне, в эндшпиле — ближе к центру
    v+=0;
   }
   score+=sideSign(side)*v;
  }
  if(wb>=2)score+=25;
  if(bb>=2)score-=25;
  return score;
 }
 function evaluateSide(s){return evaluateWhite(s)*sideSign(s.turn)}
 function moveScore(m){
  let sc=0;
  if(m.capPiece)sc+=10*VAL[CH.ptype(m.capPiece)]-VAL[CH.ptype(m.piece||'p')];
  if(m.prom)sc+=800;
  if(m.castle)sc+=60;
  return sc;
 }
 function order(moves){
  for(const m of moves)m._ord=moveScore(m);
  moves.sort((a,b)=>b._ord-a._ord);
  return moves;
 }
 function tick(){
  nodes++;
  if((nodes&63)===0&&Date.now()>deadline)aborted=true;
 }
 function negamax(s,depth,alpha,beta,ply){
  if(aborted)return 0;
  tick();
  if(depth<=0)return quiesce(s,alpha,beta,ply,3);
  const ms=CH.genMoves(s);
  if(!ms.length)return CH.inCheck(s)?-(MATE-ply):0;
  order(ms);
  for(const m of ms){
   const ns=CH.apply(s,m,{rep:false});
   const sc=-negamax(ns,depth-1,-beta,-alpha,ply+1);
   if(aborted)return alpha;
   if(sc>alpha){
    alpha=sc;
    if(alpha>=beta)break;
   }
  }
  return alpha;
 }
 function quiesce(s,alpha,beta,ply,qd){
  if(aborted)return 0;
  tick();
  const ms=CH.genMoves(s);
  if(!ms.length)return CH.inCheck(s)?-(MATE-ply):0;
  const inChk=CH.inCheck(s);
  if(inChk&&qd<=0)return evaluateSide(s);
  if(inChk){
   order(ms);
   let best=-INF;
   for(const m of ms){
    const ns=CH.apply(s,m,{rep:false});
    const sc=-quiesce(ns,-beta,-alpha,ply+1,qd-1);
    if(aborted)return best===-INF?alpha:best;
    if(sc>best)best=sc;
    if(best>alpha)alpha=best;
    if(alpha>=beta)break;
   }
   return best;
  }
  const stand=evaluateSide(s);
  if(qd<=0)return stand;
  if(stand>=beta)return beta;
  if(stand>alpha)alpha=stand;
  const caps=order(ms.filter(m=>m.capSq||m.prom));
  for(const m of caps){
   const ns=CH.apply(s,m,{rep:false});
   const sc=-quiesce(ns,-beta,-alpha,ply+1,qd-1);
   if(aborted)return alpha;
   if(sc>alpha){
    alpha=sc;
    if(alpha>=beta)break;
   }
  }
  return alpha;
 }
 function rootBest(s,ms,depth){
  let best=null,alpha=-INF;
  for(const m of ms){
   const ns=CH.apply(s,m,{rep:false});
   const sc=-negamax(ns,depth-1,-INF,-alpha,1);
   if(aborted)return null;
   if(best===null||sc>alpha){alpha=sc;best=m}
  }
  return best;
 }
 function shuffle(a){
  for(let i=a.length-1;i>0;i--){
   const j=Math.floor(Math.random()*(i+1));
   const t=a[i];a[i]=a[j];a[j]=t;
  }
  return a;
 }
 /**
  * Выбирает ход за сторону state.turn.
  * level: 2 — лёгкий (часто случайный), 4 — средний, 6 — сложный.
  */
 function bestMove(state,level){
  const lvl=+level||4;
  let ms=CH.genMoves(state);
  if(!ms.length)return null;
  nodes=0;aborted=false;
  if(lvl<=2){
   if(Math.random()<0.65)return ms[Math.floor(Math.random()*ms.length)];
   // иначе — жадный ход на один полуход по статической оценке
   let best=ms[0],bv=-INF;
   for(const m of ms){
    const ns=CH.apply(state,m,{rep:false});
    const v=-evaluateSide(ns);
    if(v>bv||(v===bv&&Math.random()<0.3)){bv=v;best=m}
   }
   return best;
  }
  // средний и сложный: перебор с ограничением времени
  const budget=lvl<=4?700:1800;
  const maxDepth=lvl<=4?2:4;
  deadline=Date.now()+budget;
  const ordered=shuffle(ms.slice());
  order(ordered);
  let best=ordered[0],prev=null;
  for(let d=1;d<=maxDepth;d++){
   // на следующей глубине пробуем прошлый лучший ход первым
   let list=ordered;
   if(prev){list=[prev,...ordered.filter(m=>m!==prev)]}
   const b=rootBest(state,list,d);
   if(aborted)break;
   if(b){best=b;prev=b}
  }
  return best;
 }
 return {bestMove,evaluateWhite,evaluateSide};
})();
