export const pieces = {
 K:['♚','Король','На Земле — шаг в любую сторону или строго вверх либо вниз. Вне Земли — только возврат по вертикали.'],
 D:['♛','Дракон','По Небу — по диагонали или на шаг по прямой. С Неба бьёт на Землю под собой и в четырёх соседних по прямой клетках, оставаясь на месте.'],
 R:['♜','Башня','На своём ярусе по горизонтали или вертикали до первой преграды.'],
 B:['♝','Оракул','По диагонали своего яруса или на соседний ярус со сдвигом на одну клетку по прямой.'],
 N:['♞','Грифон','На Небе прыжок 3×2. На Земле и между Небом и Землёй — один шаг по диагонали. В Подземье не ходит.'],
 P:['♟','Копейщик','Шаг вперёд, взятие наискосок вперёд на своём ярусе. У края на Небе становится драконом, на остальных ярусах — оракулом.']
};
export const side = p => !p || p==='.' ? null : p===p.toUpperCase()?'w':'b';
export const other = s => s==='w'?'b':'w';
export const square = i => 'НЗП'[Math.floor(i/36)]+'·'+'abcdef'[i%6]+(6-Math.floor(i/6)%6);
export function fresh(rev=0){
 const b=Array(108).fill('.');
 for(const [z,line] of ['.N.DN.','RBK.BR','.B..B.'].entries()){
   for(let x=0;x<6;x++){
     const a=z*36+x;
     b[a]=line[x].toLowerCase();
     b[a+30]=line[x];
     if(z===1 || x===1 || x===4){ b[a+6]='p'; b[a+24]='P'; }
   }
 }
 return {bot:null,board:b.join(''),turn:'w',rev,w:null,b:null,history:[],end:'',offer:null};
}
const dirs=[];
for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++){
 if(x||y||z) dirs.push([x,y,z]);
}
// Compile the same movement rules once for the board and the search worker.
function paths(piece,i){
 const color=side(piece), kind=piece.toUpperCase(), out=[];
 const x=i%6,y=Math.floor(i/6)%6,z=Math.floor(i/36);
 function ray(dx,dy,dz,max=1,mode='any'){
   const cells=[];
   for(let n=1;n<=max;n++){
     const a=x+dx*n,b=y+dy*n,c=z+dz*n;
     if(a<0||b<0||c<0||a>=6||b>=6||c>=3) break;
     cells.push(a+b*6+c*36);
   }
   if(cells.length)out.push({cells,mode});
 }
 for(const [a,b,c] of dirs){
   const axes=Math.abs(a)+Math.abs(b)+Math.abs(c);
   switch(kind){
     case 'K':
       if(z===1 && c===0)ray(a,b,0);
       if(axes===1 && c && z+c===1)ray(0,0,c);
       if(z===1 && axes===1 && c)ray(0,0,c);
       break;
     case 'R':
       if(!c && axes===1)ray(a,b,0,5);
       break;
     case 'B':
       if(axes===2)ray(a,b,c,c?1:5);
       break;
     case 'D':
       if(z!==0)break;
       if(!c)ray(a,b,0,axes===2?5:1);
       if(c===1 && axes<=2)ray(a,b,c,1,'take');
       break;
     case 'N':
       if(z===2 || !a || !b)break;
       if(!z && !c){
         ray(3*a,2*b,0);
         ray(2*a,3*b,0);
       }else if(z+c===1 || z+c===0)ray(a,b,c);
       break;
     case 'P':
       if(!c && b===(color==='w'?-1:1))ray(a,b,0,1,a?'take':'walk');
       break;
   }
 }
 return out;
}
const rays={}, incoming={w:[],b:[]};
for(const c of ['w','b'])incoming[c]=Array.from({length:108},()=>[]);
for(const p of 'KRBNDPkrbndp'){
 rays[p]=Array.from({length:108},(_,i)=>{
   const list=paths(p,i);
   for(const {cells,mode} of list)if(mode!=='walk'){
     cells.forEach((j,n)=>incoming[side(p)][j].push({i,p,between:cells.slice(0,n)}));
   }
   return list;
 });
}
export function targets(board,i){
 const out=[], piece=board[i], color=side(piece);
 for(const {cells,mode} of rays[piece][i])for(const j of cells){
   if(board[j]==='.'){
     if(mode!=='take')out.push(j);
   }else{
     if(mode!=='walk'&&side(board[j])!==color)out.push(j);
     break;
   }
 }
 return out;
}
export function attacked(board,j,by){
 if(j<0)return false;
 outer:for(const {i,p,between} of incoming[by][j]){
   if(board[i]!==p)continue;
   for(const k of between)if(board[k]!=='.')continue outer;
   return true;
 }
 return false;
}
export function check(board,color){
 return attacked(board,board.indexOf(color==='w'?'K':'k'),other(color));
}
export function distant(board,i,j){
 return board[i].toUpperCase()==='D' && i<36 && j>=36;
}
export function move(board,i,j){
 const row=Math.floor(j/6)%6, p=board[i];
 if(distant(board,i,j))return board.slice(0,j)+'.'+board.slice(j+1);
 const promotion=j<36?'D':'B';
 const to=p==='P'&&row===0?promotion:p==='p'&&row===5?promotion.toLowerCase():p;
 const empty=board.slice(0,i)+'.'+board.slice(i+1);
 return empty.slice(0,j)+to+empty.slice(j+1);
}
export function legal(board,i){
 const color=side(board[i]);
 if(!color)return [];
 return targets(board,i).filter(j=>board[j].toUpperCase()!=='K'&&!check(move(board,i,j),color));
}
export function outcome(s){
 const {board,turn,history}=s;
 let playable=false;
 for(let i=0;i<108&&!playable;i++)if(side(board[i])===turn)playable=legal(board,i).length>0;
 if(!playable)return check(board,turn)?'Мат. Победа '+(turn==='w'?'чёрных':'белых'):'Пат. Ничья';
 if(!/[^.Kk]/.test(board))return 'Два короля. Ничья';
 if(history.filter(h=>h.board===board&&h.turn===turn).length>=2)return 'Троекратное повторение. Ничья';
 if(history.length>=100&&history.slice(-100).every(h=>h.board[h.j]==='.'&&h.board[h.i].toUpperCase()!=='P'))return '50 ходов без взятия и хода копейщиком. Ничья';
 return '';
}
// Only the authority supplies the identity and GM role.
export const BOT='@npc';
export function botTurn(s){
 return !!(s.bot && !s.end && s.w && s.b && s[s.turn]===BOT);
}
export function apply(old,request,id,gm=false){
 if(!id||!request||request.rev!==old.rev)return;
 const {action,i,j}=request, s={...old,rev:old.rev+1};
 const seat=s.w===id?'w':s.b===id?'b':null;
 if(gm&&action==='reset')return fresh(s.rev);
 if(gm&&action==='seatNPC'&&!s.end&&!s.bot&&(i==='w'||i==='b')&&!s[i]&&j?.uuid&&j?.name){
   return {...s,[i]:BOT,bot:{color:i,uuid:j.uuid,name:j.name},offer:null};
 }
 if(gm&&action==='removeNPC'&&s.bot)return {...s,[s.bot.color]:null,bot:null,offer:null};
 if(gm&&action==='undo'&&s.history.length){
   // Rewind the NPC reply together with the preceding human move.
   const count=s.bot && s.history.length>1 && s.history.at(-1).turn===s.bot.color?2:1;
   const h=s.history.at(-count);
   return {...s,board:h.board,turn:h.turn,history:s.history.slice(0,-count),end:'',offer:null};
 }
 if(gm&&action==='clear')return {...s,w:null,b:null,bot:null,offer:null};
 if(s.end)return;
 if((action==='w'||action==='b')&&!seat&&!s[action])return {...s,[action]:id};
 if(!seat)return;
 if(action==='leave')return {...s,[seat]:null,offer:null};
 if(!s.w||!s.b)return;
 if(action==='resign')return {...s,end:(seat==='w'?'Белые':'Чёрные')+' сдались',offer:null};
 if(action==='draw'&&!s.bot){
   if(s.offer===seat)return {...s,offer:null};
   if(s.offer)return {...s,end:'Ничья по соглашению',offer:null};
   return {...s,offer:seat};
 }
 if(action!=='move'||seat!==s.turn||!Number.isInteger(i)||i<0||i>=108||side(s.board[i])!==seat||!legal(s.board,i).includes(j))return;
 s.history=[...s.history,{board:s.board,turn:seat,i,j}];
 s.board=move(s.board,i,j);
 s.turn=other(seat);
 if(s.offer===s.turn)s.offer=null;
 s.end=outcome(s);
 return s;
}
