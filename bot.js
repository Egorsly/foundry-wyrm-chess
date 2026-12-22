import {side,other,check,targets,move,legal} from './game.js?v=1.2.0';

export function level(int){
 const x=Math.min(30,Math.max(1,Math.trunc(int)));
 const tier=[5,8,11,14,17,20,24,28,31].findIndex(n=>x<n);
 return {ms:[120,260,550,1100,2200,4000,7000,11000,16000][tier],
   depth:[1,2,3,4,6,8,10,14,20][tier],error:Math.max(0,16-x)/20,
   title:['Новичок','Ученик','Любитель','Тактик','Эксперт','Мастер','Гроссмейстер','Архистратег','Легенда'][tier]};
}
const value={K:0,D:1100,R:510,B:420,N:365,P:105,'.':0};
for(const k of Object.keys(value))value[k.toLowerCase()]=value[k];
const MATE=100000, INF=200000, STOP=Symbol();
const pos={};
for(const p of 'KRBNDPkrbndp')pos[p]=Array.from({length:108},(_,i)=>{
 const x=i%6,y=Math.floor(i/6)%6,z=Math.floor(i/36);
 const centre=5-Math.abs(x-2.5)-Math.abs(y-2.5);
 const rank=side(p)==='w'?5-y:y;
 switch(p.toUpperCase()){
   case 'K':return z===1?-centre*4:-130;
   case 'D':return centre*15;
   case 'P':return rank*rank*(z===0?10:6)+centre*2;
   case 'N':return (z===0?20:0)+centre*6;
   case 'B':return centre*7+(z===1?20:0);
   default:return centre*3;
 }
});
function evaluate(b,c){
 let score=0;
 for(let i=0;i<108;i++){
   const p=b[i];
   if(p==='.')continue;
   let v=value[p]+pos[p][i];
   if(p!=='P'&&p!=='p'){
     const moves=targets(b,i);
     v+=moves.length*(p==='K'||p==='k'?7:4);
     for(const j of moves)if(b[j]!=='.')v+=Math.floor(value[b[j]]/40);
   }
   score+=side(p)===c?v:-v;
 }
 return score;
}
function generate(b,c,preferred,killer,history,onlyTactics){
 const all=[];
 for(let i=0;i<108;i++){
   const p=b[i];
   if(p==='.'||side(p)!==c)continue;
   for(const j of targets(b,i)){
     if(b[j]==='K'||b[j]==='k')continue;
     const id=i*108+j;
     const promotes=(p==='P'&&j%36<6)||(p==='p'&&j%36>=30);
     const tactical=promotes||b[j]!=='.';
     if(onlyTactics&&!tactical)continue;
     const rank=id===preferred?1e7:tactical?1e6+value[b[j]]*12-value[p]+(promotes?6000:0):
       id===killer?5e5:history[id]+pos[p][j]-pos[p][i];
     all.push({i,j,id,rank,tactical});
   }
 }
 return all.sort((a,b)=>b.rank-a.rank);
}

// Iterative deepening keeps a legal answer from the last fully searched depth.
export function think(s,int,limits={}){
 const profile=level(int), start=performance.now(), end=start+(limits.ms??profile.ms);
 const tt=new Map(), killers=[], history=new Int32Array(108*108);
 const seen=new Map();
 let half=0,nodes=0,depth=0,score=0,best=null,rootBest=null;
 for(const h of s.history){
   const key=h.turn+h.board;
   seen.set(key,(seen.get(key)||0)+1);
   half=h.board[h.j]!=='.'||h.board[h.i].toUpperCase()==='P'?0:half+1;
 }
 const initial=[];
 for(let i=0;i<108;i++)if(side(s.board[i])===s.turn)
   for(const j of legal(s.board,i))initial.push({i,j});
 if(!initial.length)return null;
 best=initial[0];
 function search(b,c,d,alpha,beta,ply,clock,q){
   if((++nodes&255)===0&&performance.now()>=end)throw STOP;
   const key=c+b, repetitions=seen.get(key)||0, inCheck=check(b,c);
   const draw=repetitions>=2||clock>=100||!/[dprnb]/i.test(b);
   const cacheKey=clock>85?key+clock:key;
   const entry=tt.get(cacheKey);
   const cacheable=d>0&&!draw&&!repetitions;
   if(ply&&cacheable&&entry?.depth>=d){
     const n=entry.score;
     if(!entry.bound||(entry.bound===1?n>=beta:n<=alpha))return n;
   }
   const quiet=d<=0&&!inCheck;
   let top=-INF,pick,legalCount=0;
   const orig=alpha,enemy=other(c);
   if(quiet||q>=8||draw){
     // A stand-pat score is invalid in a stalemate or checkmate.
     let canMove=false;
     outer:for(let i=0;i<108;i++){
       if(b[i]==='.'||side(b[i])!==c)continue;
       for(const j of targets(b,i)){
         if(b[j].toUpperCase()!=='K'&&!check(move(b,i,j),c)){canMove=true;break outer;}
       }
     }
     if(!canMove)return inCheck?-MATE+ply:0;
     if(draw)return 0;
     top=evaluate(b,c);
     if(top>=beta||q>=8)return top;
     alpha=Math.max(alpha,top);
   }
   const moves=generate(b,c,entry?.id,killers[ply],history,quiet);
   seen.set(key,repetitions+1);
   for(const m of moves){
     const child=move(b,m.i,m.j);
     if(check(child,c))continue;
     legalCount++;
     const nextClock=m.tactical||b[m.i].toUpperCase()==='P'?0:clock+1;
     const childScore=(depth,lo,hi)=>-search(child,enemy,depth,-hi,-lo,ply+1,nextClock,d<=0?q+1:0);
     let n;
     if(legalCount===1)n=childScore(d-1,alpha,beta);
     else{
       const reduce=d>=3&&legalCount>5&&!inCheck&&!m.tactical&&!check(child,enemy);
       n=childScore(d-1-(reduce?1:0),alpha,alpha+1);
       if(reduce&&n>alpha)n=childScore(d-1,alpha,alpha+1);
       if(n>alpha&&n<beta)n=childScore(d-1,alpha,beta);
     }
     if(n>top){top=n;pick=m.id;if(!ply)rootBest={i:m.i,j:m.j};}
     alpha=Math.max(alpha,n);
     if(alpha>=beta){
       if(!m.tactical&&d>0){killers[ply]=m.id;history[m.id]+=d*d;}
       break;
     }
   }
   if(repetitions)seen.set(key,repetitions);else seen.delete(key);
   if(!legalCount&&!quiet)return inCheck?-MATE+ply:0;
   if(cacheable&&Math.abs(top)<MATE-500&&tt.size<140000)
     tt.set(cacheKey,{score:top,depth:d,id:pick,bound:top<=orig?-1:top>=beta?1:0});
   return top;
 }
 for(let d=1;d<=(limits.depth??profile.depth);d++){
   try{
     rootBest=null;
     const n=search(s.board,s.turn,d,-INF,INF,0,half,0);
     if(!rootBest)break;
     best=rootBest;depth=d;score=n;
     if(Math.abs(score)>MATE-500||performance.now()>=end)break;
   }catch(e){if(e!==STOP)throw e;break;}
 }
 if(profile.error&&Math.random()<profile.error)best=initial[Math.floor(Math.random()*initial.length)];
 return {...best,depth,nodes,score,ms:Math.round(performance.now()-start)};
}
if(typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope){
 self.onmessage=({data})=>self.postMessage(think(data.state,data.int));
}
