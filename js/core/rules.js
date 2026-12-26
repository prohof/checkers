/* ===== Правила (чистые функции, без DOM) ===== */
const own=p=>p&&p.toLowerCase(), isK=p=>p===p.toUpperCase(), inB=(r,c)=>r>=0&&r<8&&c>=0&&c<8;
const D=[[1,1],[1,-1],[-1,1],[-1,-1]], eq=(a,b)=>a&&b&&a[0]===b[0]&&a[1]===b[1];
const lastRow=s=>s==='w'?0:7;
function initBoard(opts={}){const b=Array.from({length:8},()=>Array(8).fill(null));
 const rows=opts.fast?2:3; // быстрая партия: по 8 шашек (два ряда с каждой стороны)
 for(let r=0;r<8;r++)for(let c=0;c<8;c++)if((r+c)%2){if(r<rows)b[r][c]='b';else if(r>7-rows)b[r][c]='w';}return b}
function caps(b,r,c,p,taken,path,out,side,opts={}){
 const king=isK(p);let found=false;
 for(const [dr,dc] of D){
  let rr=r+dr,cc=c+dc;
  if(king)while(inB(rr,cc)&&!b[rr][cc]){rr+=dr;cc+=dc} // дамка долетает до жертвы издалека
  if(!inB(rr,cc))continue;
  const t=b[rr][cc];
  if(!t||own(t)===side||taken.some(x=>eq(x,[rr,cc])))continue;
  const lr=rr+dr,lc=cc+dc;
  if(inB(lr,lc)&&!b[lr][lc]){
   found=true;
   const np=(!opts.noKings&&!king&&lr===lastRow(side))?p.toUpperCase():p; // «без дамок» — превращения нет
   if(king){ // дамка может встать на ЛЮБОЕ свободное поле за жертвой
    let ar=lr,ac=lc;
    while(inB(ar,ac)&&!b[ar][ac]){caps(b,ar,ac,np,[...taken,[rr,cc]],[...path,[ar,ac]],out,side,opts);ar+=dr;ac+=dc}
   }else caps(b,lr,lc,np,[...taken,[rr,cc]],[...path,[lr,lc]],out,side,opts);
  }
 }
 if(!found&&path.length)out.push({path,caps:taken,king:isK(p)});
}
function genMoves(b,side,noForce,opts={}){
 const cap=[],quiet=[];
 for(let r=0;r<8;r++)for(let c=0;c<8;c++){
  const p=b[r][c];if(!p||own(p)!==side)continue;
  const bb=b.map(x=>x.slice());bb[r][c]=null;
  const out=[];caps(bb,r,c,p,[],[],out,side,opts);
  out.forEach(m=>cap.push({from:[r,c],...m}));
  const dirs=isK(p)?D:(side==='w'?[[-1,1],[-1,-1]]:[[1,1],[1,-1]]);
  for(const [dr,dc] of dirs){let rr=r+dr,cc=c+dc;
   while(inB(rr,cc)&&!b[rr][cc]){quiet.push({from:[r,c],path:[[rr,cc]],caps:[],king:isK(p)||(!opts.noKings&&rr===lastRow(side))});if(!isK(p))break;rr+=dr;cc+=dc}}
 }
 if(noForce&&cap.length)return cap.concat(quiet); // взятие не обязательно
 return cap.length?cap:quiet; // взятие обязательно
}
function apply(b,m){const nb=b.map(x=>x.slice());const [fr,fc]=m.from,p=nb[fr][fc];
 nb[fr][fc]=null;m.caps.forEach(([r,c])=>nb[r][c]=null);
 const [r,c]=m.path[m.path.length-1];nb[r][c]=m.king?p.toUpperCase():p;return nb}
