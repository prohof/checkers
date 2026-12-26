/* ===== Шахматы: правила (чистые функции, без DOM) =====
   Доска 8×8: строка 0 — 8-я горизонталь (чёрные), строка 7 — 1-я (белые).
   Белые фигуры — заглавные (PNBRQK), чёрные — строчные (pnbrqk), пусто — null.
   Состояние: { board, turn:'w'|'b', castling:{wK,wQ,bK,bQ}, ep:null|[r,c],
                half (полуходы без взятий и хода пешкой), full, rep:[ключи позиций] }.
   Ход: { from:[r,c], to:[r,c], prom?:'q'|'r'|'b'|'n' } (остальные поля — подсказки). */
const CH=(function(){
 const inB=(r,c)=>r>=0&&r<8&&c>=0&&c<8;
 const other=s=>s==='w'?'b':'w';
 const own=p=>p?(p===p.toUpperCase()?'w':'b'):null;
 const ptype=p=>p?p.toLowerCase():'';
 const pieceAt=(b,r,c)=>inB(r,c)?b[r][c]:null;
 const KNIGHT=[[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
 const KING=[[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
 const ROOK=[[-1,0],[1,0],[0,-1],[0,1]];
 const BISHOP=[[-1,-1],[-1,1],[1,-1],[1,1]];

 function init(){
  const b=Array.from({length:8},()=>Array(8).fill(null));
  const back=['r','n','b','q','k','b','n','r'];
  for(let c=0;c<8;c++){
   b[0][c]=back[c]; b[1][c]='p';
   b[6][c]='P'; b[7][c]=back[c].toUpperCase();
  }
  const s={board:b,turn:'w',castling:{wK:true,wQ:true,bK:true,bQ:true},ep:null,half:0,full:1,rep:[]};
  s.rep=[key(s)];
  return s;
 }
 function clone(s){
  return {
   board:s.board.map(row=>row.slice()),
   turn:s.turn,
   castling:{wK:!!s.castling.wK,wQ:!!s.castling.wQ,bK:!!s.castling.bK,bQ:!!s.castling.bQ},
   ep:s.ep?s.ep.slice():null,
   half:s.half||0,
   full:s.full||1,
   rep:Array.isArray(s.rep)?s.rep.slice():[]
  };
 }
 function key(s){
  let rows='';
  for(let r=0;r<8;r++){
   for(let c=0;c<8;c++)rows+=s.board[r][c]||'.';
   if(r<7)rows+='/';
  }
  const ep=s.ep?String.fromCharCode(97+s.ep[1])+(8-s.ep[0]):'-';
  let cs='';
  if(s.castling){
   if(s.castling.wK)cs+='K'; if(s.castling.wQ)cs+='Q';
   if(s.castling.bK)cs+='k'; if(s.castling.bQ)cs+='q';
  }
  return rows+' '+s.turn+' '+(cs||'-')+' '+ep;
 }
 function fromFen(fen){
  const parts=String(fen||'').trim().split(/\s+/);
  if(parts.length<4)throw new Error('Некорректный FEN');
  const rows=parts[0].split('/');
  if(rows.length!==8)throw new Error('Некорректный FEN: нужно 8 горизонталей');
  const board=Array.from({length:8},()=>Array(8).fill(null));
  const valid='pnbrqkPNBRQK';
  for(let r=0;r<8;r++){
   let c=0;
   for(const ch of rows[r]){
    if(ch>='1'&&ch<='8'){c+=+ch;continue}
    if(!valid.includes(ch)||c>=8)throw new Error('Некорректный FEN');
    board[r][c++]=ch;
   }
   if(c!==8)throw new Error('Некорректный FEN');
  }
  const turn=parts[1]==='b'?'b':'w';
  const cs=parts[2]||'-';
  const castling={wK:cs.includes('K'),wQ:cs.includes('Q'),bK:cs.includes('k'),bQ:cs.includes('q')};
  let ep=null;
  if(parts[3]&&parts[3]!=='-'){
   if(!/^[a-h][36]$/.test(parts[3]))throw new Error('Некорректный FEN: поле взятия на проходе');
   ep=[8-(+parts[3][1]),parts[3].charCodeAt(0)-97];
  }
  const s={board,turn,castling,ep,half:parseInt(parts[4],10)||0,full:parseInt(parts[5],10)||1,rep:[]};
  s.rep=[key(s)];
  return s;
 }
 function pieceSide(p,side){
  if(!p)return false;
  return own(p)===side;
 }
 /** Атакована ли клетка (r,c) стороной by ('w' или 'b'). */
 function isAttacked(b,r,c,by){
  const pawn=by==='w'?'P':'p';
  const pr=by==='w'?r+1:r-1; // откуда бьёт пешка этой стороны
  if(inB(pr,c-1)&&b[pr][c-1]===pawn)return true;
  if(inB(pr,c+1)&&b[pr][c+1]===pawn)return true;
  const knight=by==='w'?'N':'n';
  for(const [dr,dc] of KNIGHT){
   const rr=r+dr,cc=c+dc;
   if(inB(rr,cc)&&b[rr][cc]===knight)return true;
  }
  const king=by==='w'?'K':'k';
  for(const [dr,dc] of KING){
   const rr=r+dr,cc=c+dc;
   if(inB(rr,cc)&&b[rr][cc]===king)return true;
  }
  const rook=by==='w'?'R':'r', bishop=by==='w'?'B':'b', queen=by==='w'?'Q':'q';
  for(const [dr,dc] of ROOK){
   let rr=r+dr,cc=c+dc;
   while(inB(rr,cc)){
    const p=b[rr][cc];
    if(p){if(p===rook||p===queen)return true;break}
    rr+=dr;cc+=dc;
   }
  }
  for(const [dr,dc] of BISHOP){
   let rr=r+dr,cc=c+dc;
   while(inB(rr,cc)){
    const p=b[rr][cc];
    if(p){if(p===bishop||p===queen)return true;break}
    rr+=dr;cc+=dc;
   }
  }
  return false;
 }
 function findKing(b,side){
  const k=side==='w'?'K':'k';
  for(let r=0;r<8;r++)for(let c=0;c<8;c++)if(b[r][c]===k)return [r,c];
  return null;
 }
 function kingAttacked(b,side){
  const k=findKing(b,side);
  if(!k)return false;
  return isAttacked(b,k[0],k[1],other(side));
 }
 function inCheck(s){return kingAttacked(s.board,s.turn)}
 /** Применяет геометрию хода к копии доски (без прав рокировки и часов). */
 function moveBoard(b,m){
  const nb=b.map(row=>row.slice());
  const [fr,fc]=m.from,[tr,tc]=m.to;
  const p=nb[fr][fc];
  nb[fr][fc]=null;
  if(m.ep)nb[fr][tc]=null; // взятие на проходе: пешка соперника на той же горизонтали
  else if(nb[tr][tc])nb[tr][tc]=null;
  if(m.castle){
   const row=fr;
   if(m.castle==='K'){nb[row][5]=nb[row][7];nb[row][7]=null}
   else{nb[row][3]=nb[row][0];nb[row][0]=null}
  }
  nb[tr][tc]=m.prom?(own(p)==='w'?m.prom.toUpperCase():m.prom.toLowerCase()):p;
  return nb;
 }
 /** Приводит ход к каноническому виду по текущей позиции. */
 function normalize(s,mv){
  if(!mv||!Array.isArray(mv.from)||!Array.isArray(mv.to))throw new Error('Некорректный ход');
  const [fr,fc]=mv.from,[tr,tc]=mv.to;
  if(!inB(fr,fc)||!inB(tr,tc))throw new Error('Ход за пределы доски');
  const b=s.board,p=b[fr][fc];
  if(!p||own(p)!==s.turn)throw new Error('Ход не своей фигурой');
  const t=ptype(p);
  const target=b[tr][tc];
  const ep=!!(t==='p'&&!target&&fc!==tc&&s.ep&&tr===s.ep[0]&&tc===s.ep[1]&&
   b[fr][tc]&&own(b[fr][tc])!==s.turn&&ptype(b[fr][tc])==='p');
  const castle=t==='k'&&Math.abs(tc-fc)===2;
  let prom=null;
  if(t==='p'&&(tr===0||tr===7)){
   const raw=String(mv.prom||'q').toLowerCase();
   prom='qrbn'.includes(raw)?raw:'q';
  }
  const m={from:[fr,fc],to:[tr,tc],piece:p};
  if(prom)m.prom=prom;
  if(castle)m.castle=tc>fc?'K':'Q';
  if(ep){m.ep=true;m.capSq=[fr,tc];m.capPiece=b[fr][tc]}
  else if(target){m.capSq=[tr,tc];m.capPiece=target}
  return m;
 }
 function genMoves(s){
  const b=s.board,side=s.turn,pseudo=[];
  function add(fr,fc,tr,tc,p,extra){
   const m={from:[fr,fc],to:[tr,tc],piece:p};
   if(extra){
    if(extra.prom)m.prom=extra.prom;
    if(extra.castle)m.castle=extra.castle;
    if(extra.ep){m.ep=true;m.capSq=[fr,tc];m.capPiece=b[fr][tc]}
   }
   if(!m.capSq&&b[tr][tc]){m.capSq=[tr,tc];m.capPiece=b[tr][tc]}
   pseudo.push(m);
  }
  const enemyKing=side==='w'?'k':'K';
  for(let r=0;r<8;r++)for(let c=0;c<8;c++){
   const p=b[r][c];
   if(!p||own(p)!==side)continue;
   const t=ptype(p);
   if(t==='p'){
    const dir=side==='w'?-1:1,promoRow=side==='w'?0:7,startRow=side==='w'?6:1;
    const nr=r+dir;
    if(inB(nr,c)&&!b[nr][c]){
     if(nr===promoRow)for(const q of ['q','r','b','n'])add(r,c,nr,c,p,{prom:q});
     else add(r,c,nr,c,p);
     if(r===startRow){
      const nr2=r+2*dir;
      if(inB(nr2,c)&&!b[nr2][c])add(r,c,nr2,c,p);
     }
    }
    for(const dc of [-1,1]){
     const cr=nr,cc=c+dc;
     if(!inB(cr,cc))continue;
     const tp=b[cr][cc];
     if(tp&&own(tp)!==side&&tp!==enemyKing){
      if(cr===promoRow)for(const q of ['q','r','b','n'])add(r,c,cr,cc,p,{prom:q});
      else add(r,c,cr,cc,p);
     }else if(!tp&&s.ep&&cr===s.ep[0]&&cc===s.ep[1]&&b[r][cc]&&ptype(b[r][cc])==='p'&&own(b[r][cc])!==side){
      add(r,c,cr,cc,p,{ep:true});
     }
    }
   }else if(t==='n'){
    for(const [dr,dc] of KNIGHT){
     const rr=r+dr,cc=c+dc;
     if(!inB(rr,cc))continue;
     const tp=b[rr][cc];
     if(tp&&(own(tp)===side||tp===enemyKing))continue;
     add(r,c,rr,cc,p);
    }
   }else if(t==='k'){
    for(const [dr,dc] of KING){
     const rr=r+dr,cc=c+dc;
     if(!inB(rr,cc))continue;
     const tp=b[rr][cc];
     if(tp&&(own(tp)===side||tp===enemyKing))continue;
     add(r,c,rr,cc,p);
    }
    // рокировка
    const homeRow=side==='w'?7:0;
    const rook=side==='w'?'R':'r',by=other(side);
    if(r===homeRow&&c===4&&s.castling){
     const kRight=side==='w'?s.castling.wK:s.castling.bK;
     const qRight=side==='w'?s.castling.wQ:s.castling.bQ;
     if(kRight&&b[homeRow][7]===rook&&!b[homeRow][5]&&!b[homeRow][6]&&
        !isAttacked(b,homeRow,4,by)&&!isAttacked(b,homeRow,5,by)&&!isAttacked(b,homeRow,6,by)){
      add(r,c,homeRow,6,p,{castle:'K'});
     }
     if(qRight&&b[homeRow][0]===rook&&!b[homeRow][1]&&!b[homeRow][2]&&!b[homeRow][3]&&
        !isAttacked(b,homeRow,4,by)&&!isAttacked(b,homeRow,3,by)&&!isAttacked(b,homeRow,2,by)){
      add(r,c,homeRow,2,p,{castle:'Q'});
     }
    }
   }else{
    const dirs=t==='r'?ROOK:t==='b'?BISHOP:ROOK.concat(BISHOP);
    for(const [dr,dc] of dirs){
     let rr=r+dr,cc=c+dc;
     while(inB(rr,cc)){
      const tp=b[rr][cc];
      if(!tp){add(r,c,rr,cc,p);rr+=dr;cc+=dc;continue}
      if(own(tp)!==side&&tp!==enemyKing)add(r,c,rr,cc,p);
      break;
     }
    }
   }
  }
  const legal=[];
  for(const m of pseudo){
   const nb=moveBoard(b,m);
   if(!kingAttacked(nb,side))legal.push(m);
  }
  return legal;
 }
 /**
  * Применяет ход и возвращает новое состояние.
  * opts.rep === false — не вести историю позиций (для поиска ботом).
  */
 function apply(s,mv,opts={}){
  const m=normalize(s,mv);
  const [fr,fc]=m.from,[tr,tc]=m.to,p=m.piece;
  const t=ptype(p);
  const nb=moveBoard(s.board,m);
  const cr={wK:!!s.castling.wK,wQ:!!s.castling.wQ,bK:!!s.castling.bK,bQ:!!s.castling.bQ};
  if(t==='k'){
   if(own(p)==='w'){cr.wK=false;cr.wQ=false}
   else{cr.bK=false;cr.bQ=false}
  }
  const touch=(r,c)=>(fr===r&&fc===c)||(tr===r&&tc===c);
  if(touch(7,7))cr.wK=false; // ладья h1 ушла или её взяли
  if(touch(7,0))cr.wQ=false;
  if(touch(0,7))cr.bK=false;
  if(touch(0,0))cr.bQ=false;
  let ep=null;
  if(t==='p'&&Math.abs(tr-fr)===2){
   const oppPawn=own(p)==='w'?'p':'P';
   const mid=(fr+tr)/2;
   if((fc>0&&nb[tr][fc-1]===oppPawn)||(fc<7&&nb[tr][fc+1]===oppPawn))ep=[mid,fc];
  }
  const captured=!!m.capSq;
  const half=(t==='p'||captured)?0:(s.half||0)+1;
  const full=(s.full||1)+(own(p)==='b'?1:0);
  const prevRep=Array.isArray(s.rep)?s.rep:[];
  const out={board:nb,turn:other(s.turn),castling:cr,ep,half,full,rep:prevRep};
  if(opts.rep!==false)out.rep=prevRep.concat([key(out)]);
  return out;
 }
 function insufficient(b){
  let minors=0,bishopColors=[];
  for(let r=0;r<8;r++)for(let c=0;c<8;c++){
   const p=b[r][c];
   if(!p)continue;
   const t=ptype(p);
   if(t==='k')continue;
   if(t==='p'||t==='r'||t==='q')return false;
   if(t==='n'){minors++;if(minors>1)return false}
   else if(t==='b'){minors++;bishopColors.push((r+c)&1);if(minors>1&&bishopColors.some(x=>x!==bishopColors[0]))return false}
  }
  if(minors<=1)return true;
  return bishopColors.length===minors&&bishopColors.every(x=>x===bishopColors[0]);
 }
 /**
  * Итог позиции: {over,winner,reason,check}.
  * reason: null|'mate'|'stalemate'|'fifty'|'repetition'|'material'.
  */
 function result(s,moves){
  const ms=moves||genMoves(s);
  if(!ms.length){
   if(kingAttacked(s.board,s.turn))return {over:true,winner:other(s.turn),reason:'mate',check:true};
   return {over:true,winner:null,reason:'stalemate',check:false};
  }
  if((s.half||0)>=100)return {over:true,winner:null,reason:'fifty',check:false};
  if(Array.isArray(s.rep)&&s.rep.length){
   const last=s.rep[s.rep.length-1];
   let n=0;
   for(const k of s.rep)if(k===last)n++;
   if(n>=3)return {over:true,winner:null,reason:'repetition',check:false};
  }
  if(insufficient(s.board))return {over:true,winner:null,reason:'material',check:false};
  return {over:false,winner:null,reason:null,check:kingAttacked(s.board,s.turn)};
 }
 return {
  init,clone,key,fromFen,genMoves,apply,normalize,inCheck,isAttacked,findKing,
  result,insufficient,own,other,ptype,inB
 };
})();
