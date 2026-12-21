import {fresh,apply,pieces,legal,side,check,square,distant} from './game.js?v=1.1.0';

const ID='wyrm-chess';
const read=()=>game.settings.get(ID,'match11');
let queue=Promise.resolve(), host, root, selected=null, flipped=false, rules=false, timer;
function failed(error){
 console.error('[wyrm-chess]',error);
 ui.notifications.error('Не удалось сохранить действие в шахматах. Подробности в консоли.');
}
Hooks.once('init',()=>{
 game.settings.register(ID,'match11',{scope:'world',config:false,type:Object,default:fresh(),onChange:()=>{
   clearTimeout(timer);
   selected=null;
   if(root)render();
 }});
 game.keybindings.register(ID,'open',{name:'Драконьи шахматы',editable:[{key:'KeyD',modifiers:['Alt','Shift']}],onDown:()=>{openTable();return true;}});
 game.modules.get(ID).api={open:openTable};
});
Hooks.on('getSceneControlButtons',controls=>{
 const tools=controls.tokens?.tools;
 if(tools)tools[ID]={name:ID,title:'Драконьи шахматы',icon:'fas fa-chess-knight',order:Object.keys(tools).length,button:true,visible:true,onChange:openTable};
});
Hooks.on('updateUser',(user,delta,options,author)=>{
 const raw=delta.flags?.[ID]?.request;
 if(!game.user.isActiveGM||author!==user.id||typeof raw!=='string'||raw.length>256)return;
 queue=queue.then(async()=>{
   if(!game.user.isActiveGM)return;
   const next=apply(read(),JSON.parse(raw),author,user.isGM);
   if(next)await game.settings.set(ID,'match11',next);
 }).catch(failed);
});
async function send(action,i,j){
 if(!game.users.activeGM)return ui.notifications.warn('Для игры нужен подключённый ГМ.');
 const rev=read().rev;
 clearTimeout(timer);
 timer=setTimeout(()=>{if(read().rev===rev)ui.notifications.warn('Ход не подтверждён. Проверьте подключение ГМа и очередь хода.');},6000);
 try{
   await game.user.setFlag(ID,'request',JSON.stringify({rev,action,i,j,nonce:Date.now()}));
 }catch(e){clearTimeout(timer);failed(e);}
}
function closeTable(){
 host?.remove();
 root=host=null;
 selected=null;
}
function openTable(){
 if(host)return;
 flipped=read().b===game.user.id;
 host=document.createElement('div');
 root=host.attachShadow({mode:'open'});
 const link=document.createElement('link');
 link.rel='stylesheet';
 link.href=new URL('./table.css',import.meta.url).href;
 root.append(link,document.createElement('main'));
 host.addEventListener('keydown',e=>{
   e.stopPropagation();
   if(e.key==='Escape'){
     if(selected!==null){selected=null;highlight(null);}
     else closeTable();
   }
 });
 root.addEventListener('click',click);
 for(const event of ['pointerover','focusin'])root.addEventListener(event,e=>{
   const cell=e.target.closest('[data-i]');
   if(cell&&selected===null)highlight(+cell.dataset.i);
 });
 root.addEventListener('pointerout',e=>{
   if(selected===null&&e.target.closest('[data-i]')&&!e.relatedTarget?.closest?.('[data-i]'))highlight(null);
 });
 root.addEventListener('dragstart',e=>{
   const cell=e.target.closest('[data-i]');
   if(!cell||!canMove(+cell.dataset.i)){e.preventDefault();return;}
   selected=+cell.dataset.i;
   highlight(selected);
   e.dataTransfer.setData('text/plain',square(selected));
 });
 root.addEventListener('dragover',e=>{if(selected!==null&&e.target.closest('.target'))e.preventDefault();});
 root.addEventListener('drop',e=>{
   e.preventDefault();
   const cell=e.target.closest('.target');
   if(cell&&selected!==null)choose(+cell.dataset.i);
 });
 document.body.append(host);
 render();
 root.querySelector('[data-act="close"]').focus();
}
function seat(s){return s.w===game.user.id?'w':s.b===game.user.id?'b':null;}
function canMove(i){
 const s=read();
 return !s.end&&s.w&&s.b&&seat(s)===s.turn&&side(s.board[i])===s.turn;
}
const ask={reset:'Завершить текущую партию и очистить историю?',clear:'Освободить оба места, сохранив позицию?',undo:'Отменить последний ход и продолжить партию?',resign:'Сдаться?',leave:'Освободить своё место?'};
function click(e){
 const btn=e.target.closest('button');
 if(!btn)return;
 if(btn.dataset.i!==undefined)return choose(+btn.dataset.i);
 const a=btn.dataset.act;
 if(a==='close')return closeTable();
 if(a==='flip'){flipped=!flipped;return render();}
 if(a==='rules'){rules=!rules;return render();}
 if(ask[a]&&!window.confirm(ask[a]))return;
 if(a==='b'||a==='w')flipped=a==='b';
 send(a);
}
function choose(i){
 const s=read();
 if(selected!==null&&canMove(selected)&&legal(s.board,selected).includes(i)){
   const from=selected;
   selected=null;
   highlight(null);
   return send('move',from,i);
 }
 selected=selected===i||!side(s.board[i])?null:i;
 highlight(selected);
}
function highlight(i){
 const s=read(), p=s.board[i], info=root.querySelector('output');
 for(const cell of root.querySelectorAll('.target,.picked')){
   cell.classList.remove('target','picked','capture');
   cell.removeAttribute('title');
 }
 if(!side(p)||s.end){
   info.textContent=s.end||'Наведите на фигуру, чтобы увидеть ходы. Выберите её кликом или перетащите.';
   return;
 }
 const list=legal(s.board,i);
 root.querySelector('[data-i="'+i+'"]').classList.add('picked');
 for(const j of list){
   const el=root.querySelector('[data-i="'+j+'"]');
   el.classList.add('target');
   if(side(s.board[j]))el.classList.add('capture');
   if(distant(s.board,i,j))el.title='Дальний удар. Дракон остаётся на Небе.';
 }
 const [,name,desc]=pieces[p.toUpperCase()];
 info.textContent=name+'  '+square(i)+'  ·  '+list.length+'  ·  '+desc+(canMove(i)?'':'  (Просмотр)');
}
const button=(act,label)=>'<button data-act="'+act+'">'+label+'</button>';
const icon=p=>pieces[p.toUpperCase()]?.[0]||'';
function render(){
 const s=read(), me=seat(s), last=s.history.at(-1), danger=check(s.board,s.turn);
 const status=s.end||(!s.w||!s.b?'Ожидание соперника':(danger?'Шах!  ':'')+(me===s.turn?'Ваш ход':s.turn==='w'?'Ход белых':'Ход чёрных'));
 const seats=['w','b'].map(c=>{
   const label=c==='w'?'Белые':'Чёрные';
   return !s[c]&&!me&&!s.end?button(c,'Играть за '+(c==='w'?'белых':'чёрных')):
     '<span>'+label+' · <b id="'+c+'"></b></span>';
 }).join('');
 const boards=['Небо','Земля','Подземье'].map((name,z)=>{
   let cells='';
   for(let n=0;n<36;n++){
     const i=z*36+(flipped?35-n:n),p=s.board[i],color=side(p);
     const title=square(i)+(color?' '+pieces[p.toUpperCase()][1]+(color==='w'?' (белые)':' (чёрные)'):'');
     const cls=['cell',color||'',(n+Math.floor(n/6))%2?'dark':'',last&&(last.i===i||last.j===i)?'last':'',danger&&color===s.turn&&p.toUpperCase()==='K'?'check':''].join(' ');
     cells+='<button aria-label="'+title+'" class="'+cls+'" data-i="'+i+'" draggable="'+Boolean(canMove(i))+'">'+
       (n%6===0?'<small>'+square(i).slice(-1)+'</small>':'')+icon(p)+(n>=30?'<sub>'+square(i)[2]+'</sub>':'')+'</button>';
   }
   return '<section class="zone z'+z+'"><h2>'+name+'</h2><div class="grid">'+cells+'</div></section>';
 }).join('');
 const log=s.history.map(({board,i,j},n)=>'<li>'+(n+1)+'. '+icon(board[i])+' '+square(i)+(distant(board,i,j)?' ⇣ ':side(board[j])?' × ':' → ')+square(j)+'</li>').reverse().join('');
 const captured=c=>s.history.map(h=>h.board[h.j]).filter(p=>side(p)===c).map(icon).join('')||'—';
 const actions=me&&!s.end?button('leave','Встать')+(s.w&&s.b?button('draw',!s.offer?'Предложить ничью':s.offer===me?'Отозвать ничью':'Принять ничью')+button('resign','Сдаться'):''):'';
 const gm=game.user.isGM?(last?button('undo','Вернуть ход'):'')+button('clear','Освободить места')+button('reset','Новая партия'):'';
 root.querySelector('main').innerHTML='<header><strong>Три короны</strong><em>'+status+'</em>'+button('flip','Развернуть')+button('rules',rules?'Скрыть правила':'Правила')+button('close','Закрыть ×')+'</header>'+
 '<nav>'+seats+actions+'</nav>'+
 (rules?'<article>Мат королю приносит победу. Белые идут к шестой горизонтали, чёрные к первой. Высота — третья ось. Только грифон перепрыгивает фигуры. Рокировки и взятия на проходе нет. Ничья при пате, двух королях, трёх повторениях позиции, 50 ходах каждой стороны без взятия и хода копейщика или по соглашению.'+Object.values(pieces).map(([g,n,d])=>'<p>'+g+' <b>'+n+'</b> · '+d+'</p>').join('')+'</article>':'')+
 '<div class="boards">'+boards+'</div><output></output><footer><span>🟢 Ход　🔴 Взятие　🟡 Последний ход</span>'+gm+'</footer>'+
 '<aside>Потери белых　'+captured('w')+'　　 Потери чёрных　'+captured('b')+'</aside><ol>'+log+'</ol>';
 for(const c of ['w','b']){
   const el=root.getElementById(c);
   if(el)el.textContent=s[c]?(game.users.get(s[c])?.name||'Игрок вышел')+(me===c?' (вы)':''):'Свободно';
 }
 highlight(selected);
}
