export const pieces = {
 K:['♚','Король','На соседнюю клетку, включая любой соседний ярус.'],
 D:['♛','Дракон','По прямой или диагонали своего яруса. На соседний ярус — прямо или со сдвигом на одну клетку.'],
 R:['♜','Башня','По прямой вдоль любой из трёх осей.'],
 B:['♝','Оракул','По диагонали своего яруса или вертикальной плоскости.'],
 N:['♞','Грифон','Прыжок на две клетки по одной оси и на одну по другой, включая высоту.'],
 P:['♟','Копейщик','Вперёд на одну. Бьёт впереди со сдвигом на клетку вбок или по высоте. У края становится драконом.']
};
export const side = p => !p || p==='.' ? null : p===p.toUpperCase()?'w':'b';
export const other = s => s==='w'?'b':'w';
export const square = i => 'НЗП'[Math.floor(i/36)]+'·'+'abcdef'[i%6]+(6-Math.floor(i/6)%6);
export function fresh(rev=0){
 const b=Array(108).fill('.');
 for(const [z,line] of ['.N..N.','RBKDBR','.B..B.'].entries()){
   for(let x=0;x<6;x++){
     const a=z*36+x;
     b[a]=line[x].toLowerCase();
     b[a+30]=line[x];
     if(z===1 || x===1 || x===4){ b[a+6]='p'; b[a+24]='P'; }
   }
 }
 return {board:b.join(''),turn:'w',rev,w:null,b:null,history:[],end:'',offer:null};
}
const dirs=[];
for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++){
 if(x||y||z) dirs.push([x,y,z]);
}
function targets(board,i){
 const color=side(board[i]), kind=board[i].toUpperCase(), out=[];
 const x=i%6,y=Math.floor(i/6)%6,z=Math.floor(i/36);
 function ray(dx,dy,dz,max=1,mode='any'){
   for(let n=1;n<=max;n++){
     const a=x+dx*n,b=y+dy*n,c=z+dz*n;
     if(a<0||b<0||c<0||a>=6||b>=6||c>=3) break;
     const j=a+b*6+c*36, occupant=side(board[j]);
     if(occupant!==color && (mode==='any'||(mode==='take'?occupant:!occupant))) out.push(j);
     if(occupant) break;
   }
 }
 for(const [a,b,c] of dirs){
   const axes=Math.abs(a)+Math.abs(b)+Math.abs(c);
   switch(kind){
     case 'K': ray(a,b,c); break;
     case 'R': if(axes===1)ray(a,b,c,5); break;
     case 'B': if(axes===2)ray(a,b,c,5); break;
     case 'D': ray(a,b,c,c?1:5); break;
     case 'N':
       if(axes!==2)break;
       if(a)ray(2*a,b,c);
       if(b)ray(a,2*b,c);
       if(c)ray(a,b,2*c);
       break;
     case 'P':
       if(b===(color==='w'?-1:1)&&axes<=2)ray(a,b,c,1,axes===1?'walk':'take');
   }
 }
 return out;
}
export function check(board,color){
 const king=board.indexOf(color==='w'?'K':'k');
 for(let i=0;i<108;i++)if(side(board[i])===other(color)&&targets(board,i).includes(king))return true;
 return false;
}
function move(board,i,j){
 const a=[...board], row=Math.floor(j/6)%6;
 a[j]=a[i]==='P'&&row===0?'D':a[i]==='p'&&row===5?'d':a[i];
 a[i]='.';
 return a.join('');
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
export function apply(old,request,id,gm=false){
 if(!id||!request||request.rev!==old.rev)return;
 const {action,i,j}=request, s={...old,rev:old.rev+1};
 const seat=s.w===id?'w':s.b===id?'b':null;
 if(gm&&action==='reset')return fresh(s.rev);
 if(gm&&action==='undo'&&s.history.length){
   const h=s.history.at(-1);
   return {...s,board:h.board,turn:h.turn,history:s.history.slice(0,-1),end:'',offer:null};
 }
 if(gm&&action==='clear')return {...s,w:null,b:null,offer:null};
 if(s.end)return;
 if((action==='w'||action==='b')&&!seat&&!s[action])return {...s,[action]:id};
 if(!seat)return;
 if(action==='leave')return {...s,[seat]:null,offer:null};
 if(!s.w||!s.b)return;
 if(action==='resign')return {...s,end:(seat==='w'?'Белые':'Чёрные')+' сдались',offer:null};
 if(action==='draw'){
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
