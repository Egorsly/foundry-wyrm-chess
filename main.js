import {fresh,apply,pieces,legal,side,check,square,distant,BOT,botTurn} from './game.js?v=1.2.0';
import {level} from './bot.js?v=1.2.0';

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
   schedule();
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
   const req=JSON.parse(raw);
   if(req?.action==='seatNPC'){
     if(!user.isGM||typeof req.j!=='string')return;
     const actor=await resolveNPC(req.j);
     if(!actor)return;
     req.j={uuid:actor.uuid,name:actor.name};
   }
   if(!game.user.isActiveGM)return;
   const next=apply(read(),req,author,user.isGM);
   if(next)await game.settings.set(ID,'match11',next);
 }).catch(failed);
});
// Only the active GM resolves actors and runs the worker. Never trust a client score.
function intelligence(actor){
 const value=Number(actor?.system?.abilities?.int?.value);
 return actor?.type==='npc'&&Number.isFinite(value)&&value>0?Math.trunc(value):null;
}
async function resolveNPC(uuid){
 if(!/^(Actor\.[a-zA-Z0-9_-]+|Scene\.[a-zA-Z0-9_-]+\.Token\.[a-zA-Z0-9_-]+\.Actor\.[a-zA-Z0-9_-]+)$/.test(uuid))return null;
 const actor=await fromUuid(uuid);
 return intelligence(actor)?actor:null;
}
let job=null, pending;
function stop(){
 if(job){job.worker?.terminate();clearTimeout(job.timeout);job=null;}
}
function schedule(){
 clearTimeout(pending);
 pending=setTimeout(()=>runNPC().catch(botFailed),100);
}
function botFailed(error){
 stop();
 console.error('[wyrm-chess] NPC',error);
 ui.notifications.error('НПС не смог сделать ход. Проверьте актёра и нажмите «Повторить ход НПС».');
}
async function runNPC(){
 const s=read();
 if(!game.user.isActiveGM||!botTurn(s)){stop();return;}
 if(job?.rev===s.rev)return;
 stop();
 const ticket=job={rev:s.rev};
 const active=()=>ticket===job&&game.user.isActiveGM&&read().rev===s.rev;
 const actor=await resolveNPC(s.bot.uuid);
 if(!active())return;
 const int=intelligence(actor);
 if(!int)throw Error('Нет НПС или значения Интеллекта');
 const worker=ticket.worker=new Worker(new URL('./bot.js?v=1.2.0',import.meta.url),{type:'module'});
 ticket.timeout=setTimeout(()=>{if(active())botFailed(Error('Timeout'));},level(int).ms+10000);
 worker.onerror=e=>{if(active())botFailed(e);};
 worker.onmessage=({data})=>{
   if(!active())return;
   worker.terminate();
   clearTimeout(ticket.timeout);
   if(!data)return botFailed(Error('No move'));
   const {i,j,depth,nodes,ms}=data;
   console.debug('[wyrm-chess] NPC',{depth,nodes,ms});
   ticket.timeout=setTimeout(()=>{
     queue=queue.then(async()=>{
       if(!active())return;
       const next=apply(read(),{action:'move',i,j,rev:s.rev},BOT);
       if(!next)throw Error('Illegal NPC move');
       await game.settings.set(ID,'match11',next);
       if(job===ticket)stop();
     }).catch(botFailed);
   },Math.max(0,500-ms));
 };
 worker.postMessage({state:{board:s.board,turn:s.turn,history:s.history},int});
}
Hooks.once('ready',schedule);
Hooks.on('userConnected',schedule);

function renderNPC(s){
 const area=root.querySelector('.npc');
 if(!area)return;
 if(s.bot){
   area.innerHTML=button('removeNPC','Убрать НПС')+(botTurn(s)&&game.user.isActiveGM?button('retry','Повторить ход НПС'):'');
   const label=document.createElement('span');
   area.prepend(label);
   label.textContent=s.bot.name;
   resolveNPC(s.bot.uuid).then(a=>{
     const int=intelligence(a);
     label.textContent=int?describe(a):'НПС недоступен. Выберите другого.';
   }).catch(()=>{label.textContent='НПС недоступен';});
   return;
 }
 if(s.w&&s.b||s.end)return;
 const chosen=(globalThis.canvas?.tokens?.controlled??[]).map(t=>t.actor).filter(intelligence);
 const actors=Array.from(game.actors??[]).filter(intelligence).sort((a,b)=>a.name.localeCompare(b.name,'ru'));
 const options=new Map([...chosen,...actors].map(a=>[a.uuid,a]));
 if(!options.size){area.textContent='Для игры с ботом создайте НПС с Интеллектом или выделите его токен и откройте доску заново.';return;}
 area.innerHTML='<label>Посадить НПС <select aria-label="Соперник"></select></label>'+
   (!s.w?button('npcW','За белых'):'')+(!s.b?button('npcB','За чёрных'):'');
 const select=area.querySelector('select');
 for(const [uuid,a] of options)select.add(new Option((chosen.includes(a)?'★ ':'')+describe(a),uuid));
 if(options.has(preferredNPC))select.value=preferredNPC;
 select.onchange=()=>{preferredNPC=select.value;};
}
let preferredNPC=null;
function describe(actor){
 const int=intelligence(actor), tier=level(int);
 return actor.name+' · ИНТ '+int+' · '+tier.title+' · до '+(tier.ms/1000)+' с';
}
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
 preferredNPC=null;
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
 if(a==='npcW'||a==='npcB'){
   const uuid=root.querySelector('.npc select').value;
   return send('seatNPC',a==='npcW'?'w':'b',uuid);
 }
 if(a==='retry'){stop();return schedule();}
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
 const status=s.end||(botTurn(s)?'НПС обдумывает ход…':!s.w||!s.b?'Ожидание соперника':(danger?'Шах!  ':'')+(me===s.turn?'Ваш ход':s.turn==='w'?'Ход белых':'Ход чёрных'));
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
 const actions=me&&!s.end?button('leave','Встать')+(s.w&&s.b?(s.bot?'':button('draw',!s.offer?'Предложить ничью':s.offer===me?'Отозвать ничью':'Принять ничью'))+button('resign','Сдаться'):''):'';
 const gm=game.user.isGM?(last?button('undo',s.bot?'Назад до хода игрока':'Вернуть ход'):'')+button('clear','Освободить места')+button('reset','Новая партия'):'';
 root.querySelector('main').innerHTML='<header><strong>Три короны</strong><em>'+status+'</em>'+button('flip','Развернуть')+button('rules',rules?'Скрыть правила':'Правила')+button('close','Закрыть ×')+'</header>'+
 '<nav>'+seats+actions+'</nav>'+(game.user.isGM?'<div class="npc"></div>':'')+
 (rules?'<article>Мат королю приносит победу. Белые идут к шестой горизонтали, чёрные к первой. Высота — третья ось. Только грифон перепрыгивает фигуры. Рокировки и взятия на проходе нет. Ничья при пате, двух королях, трёх повторениях позиции, 50 ходах каждой стороны без взятия и хода копейщика или по соглашению.'+Object.values(pieces).map(([g,n,d])=>'<p>'+g+' <b>'+n+'</b> · '+d+'</p>').join('')+'</article>':'')+
 '<div class="boards">'+boards+'</div><output></output><footer><span>🟢 Ход　🔴 Взятие　🟡 Последний ход</span>'+gm+'</footer>'+
 '<aside>Потери белых　'+captured('w')+'　　 Потери чёрных　'+captured('b')+'</aside><ol>'+log+'</ol>';
 for(const c of ['w','b']){
   const el=root.getElementById(c);
   if(el)el.textContent=s[c]===BOT?'НПС · '+s.bot.name:s[c]?(game.users.get(s[c])?.name||'Игрок вышел')+(me===c?' (вы)':''):'Свободно';
 }
 renderNPC(s);
 highlight(selected);
}
