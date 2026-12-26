/* ===== Бот: минимакс + альфа-бета отсечение ===== */
function evalB(b){let s=0;
 for(let r=0;r<8;r++)for(let c=0;c<8;c++){const p=b[r][c];if(!p)continue;
  const bl=own(p)==='b';
  let v=isK(p)?300:100+(bl?r:7-r)*5;
  if(!isK(p)&&(bl?r===0:r===7))v+=8; // охрана своего последнего ряда
  if(c===0||c===7)v+=4; // шашка у края труднее для боя
  if(r>1&&r<6&&c>1&&c<6)v+=3; // центр
  s+=own(p)==='b'?v:-v}
 return s}
function search(b,side,d,a,be,gv,opts={},noForce=false){
 const ms=genMoves(b,side,noForce,opts);
 // поддавки (gv): остаться без ходов — победа, поэтому знак результата переворачивается
 if(!ms.length)return gv?(side==='b'?1e5-d:-1e5-d):(side==='b'?-1e5-d:1e5+d);
 // поддавки: чем меньше у нас сильных шашек, тем лучше — берём оценку со знаком минус
 if(d<=0&&(d<-3||!ms[0].caps.length))return gv?-evalB(b):evalB(b); // не обрываем расчёт посреди размена
 ms.sort((x,y)=>y.caps.length-x.caps.length); // сначала взятия: больше отсечений
 let v=side==='b'?-Infinity:Infinity;
 for(const m of ms){const x=search(apply(b,m),side==='b'?'w':'b',d-1,a,be,gv,opts,noForce);
  if(side==='b'){v=Math.max(v,x);a=Math.max(a,v)}else{v=Math.min(v,x);be=Math.min(be,v)}
  if(a>=be)break}
 return v}
function bestMove(b,depth,side='b',free=false,gv=false,opts={}){
 const noForce=!!opts.noForce; // общее условие «без обязательного взятия»
 const ms=genMoves(b,side,free||noForce,opts).sort(()=>Math.random()-.5);let best=ms[0],bv=-Infinity;
 if(depth<=2){if(Math.random()<.7)return ms[0];depth=1} // лёгкий: чаще ходит наугад
 for(const m of ms){const v=search(apply(b,m),side==='b'?'w':'b',depth-1,-Infinity,Infinity,gv,opts,noForce);
  const sc=side==='b'?v:-v; // оценка с точки зрения играющего бота
  if(sc>bv){bv=sc;best=m}}
 return best}
