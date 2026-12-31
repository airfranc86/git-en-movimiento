/**
 * UI: dibuja las fotos del motor sobre un SVG, maneja la terminal,
 * los controles de reproducción, la ruta de aprendizaje y la comparativa.
 */
(function () {
'use strict';
const {build,reachable,describe,SC,ROUTE,LEVEL,LV_NAME,RUTA,toHash,fromHash,
  QUESTIONS,questionKey,questionBefore,isPracticed}=window.GitSim;

/** Todo lo ajustable está acá. */
const CONFIG={
  graph:{DX:84,DY:104,TOP:100,LEFT:92},    // separación entre commits, entre carriles y márgenes del SVG
  maxZoom:1.25,                             // cuánto puede crecer el grafo si sobra ancho
  followPad:60,                             // aire alrededor de lo que se sigue al desplazar el grafo
  autoplayMs:2800,                          // tiempo entre pasos en modo reproducir
  storagePrefix:'gitsim:',                  // prefijo de claves en localStorage
};

/** localStorage tolerante a fallos (modo privado, cuota llena, bloqueado). */
const store={
  get(k){try{return localStorage.getItem(CONFIG.storagePrefix+k);}catch(e){return null;}},
  set(k,v){try{localStorage.setItem(CONFIG.storagePrefix+k,String(v));}catch(e){}},
};

const NS='http://www.w3.org/2000/svg';
const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const fmt=s=>esc(s).replace(/\|([^|]+)\|/g,'<code>$1</code>');
function el(tag,attrs,parent){const e=document.createElementNS(NS,tag);if(attrs)for(const k in attrs)e.setAttribute(k,attrs[k]);if(parent)parent.appendChild(e);return e;}
const trunc=(s,n)=>s.length>n?s.slice(0,n-1)+'…':s;
const {DX,DY,TOP,LEFT}=CONFIG.graph;
const REF_H=22; // alto que ocupa cada etiqueta de rama apilada sobre un commit
const pos=c=>({x:LEFT+(c.seq-1)*DX,y:TOP+c.lane*DY});
const RISK={bajo:'Riesgo bajo',medio:'Riesgo medio',alto:'Riesgo alto'};

const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const smooth=()=>reduced.matches?'auto':'smooth';
/** Mensaje breve para lectores de pantalla. */
const announce=t=>{$('#announce').textContent=t;};
/** Mismo corte que el media query de styles.css: panel de ruta plegado y controles fijos abajo. */
const narrow=matchMedia('(max-width:980px)');

const ST={sc:null,snaps:[],i:0,timer:null,L:null,M:null,lost:[],W:0,H:0,k:1,picks:{},askNext:false};
const svg=$('#graph'),wrap=$('#graphWrap');

function initSvg(){
  svg.innerHTML='';
  let maxSeq=1,maxLane=ST.sc.lanes.length-1;
  ST.snaps.forEach(s=>Object.values(s.commits).forEach(c=>{maxSeq=Math.max(maxSeq,c.seq);maxLane=Math.max(maxLane,c.lane);}));
  const W=LEFT+(maxSeq-1)*DX+68, {y0,y1}=verticalRange(maxLane),H=y1-y0;
  svg.setAttribute('viewBox',`0 ${y0} ${W} ${H}`);ST.W=W;ST.H=H;fitGraph();
  const L={lanes:el('g',{},svg),edges:el('g',{},svg),nodes:el('g',{},svg),refs:el('g',{},svg),tags:el('g',{},svg)};
  ST.sc.lanes.forEach((name,i)=>{const y=TOP+i*DY;el('line',{class:'lane-line',x1:LEFT-20,x2:W-10,y1:y,y2:y},L.lanes);
    const g=el('g',{class:'lane-tag'},L.tags);el('rect',{x:6,y:y-9,width:name.length*6+12,height:18,rx:4},g);const t=el('text',{class:'lane-lbl',x:12,y:y+4},g);t.textContent=name;});
  ST.L=L;ST.M={nodes:new Map(),edges:new Map(),refs:new Map()};ST.fresh=true;pinLaneTags();
}
/** Alto que usa este escenario en todos sus pasos: así el grafo no reserva lugar que nunca ocupa ni salta al avanzar. */
function verticalRange(maxLane){
  let stack=1,author=false;
  ST.snaps.forEach(s=>{
    const n={};
    [...Object.values(s.branches),...Object.values(s.remotes)].forEach(id=>{if(s.commits[id].lane===0)stack=Math.max(stack,n[id]=(n[id]||0)+1);});
    Object.values(s.commits).forEach(c=>{if(c.lane===maxLane&&c.author!=='vos')author=true;});
  });
  return {y0:TOP-40-(stack-1)*REF_H-14,y1:TOP+maxLane*DY+(author?56:44)};
}
/** Agranda el grafo si sobra ancho; nunca lo achica, porque el texto dejaría de leerse. */
function fitGraph(){
  ST.k=Math.max(1,Math.min(CONFIG.maxZoom,wrap.clientWidth/ST.W));
  svg.setAttribute('width',ST.W*ST.k);svg.setAttribute('height',ST.H*ST.k);
}
/** Los nombres de carril quedan fijos a la izquierda aunque el grafo se desplace. */
function pinLaneTags(){ST.L.tags.setAttribute('transform',`translate(${wrap.scrollLeft/ST.k},0)`);}
/**
 * Si el grafo no entra en pantalla, lo desplaza hasta lo que importa en este
 * paso: HEAD, los commits recién creados y los que acaban de quedar huérfanos.
 * Si no entran todos, suelta primero los huérfanos y después HEAD.
 */
function follow(animate){
  const w=wrap.clientWidth,total=ST.W*ST.k,s=ST.snaps[ST.i],pad=CONFIG.followPad;
  if(total<=w)return;
  const head=s.branches[s.head],fresh=s.hl.filter(id=>s.commits[id]);
  const range=ids=>{const xs=ids.map(id=>pos(s.commits[id]).x*ST.k);return [Math.min(...xs)-pad,Math.max(...xs)+pad];};
  const options=[[head,...fresh,...ST.lost],[head,...fresh,...ST.lost.slice(-1)],[head,...fresh],[fresh[fresh.length-1]||head]].map(range);
  const [lo,hi]=options.find(([a,b])=>b-a<=w)||options[options.length-1];
  const left=Math.max(0,Math.min(total-w,(lo+hi-w)/2));
  wrap.scrollTo({left,behavior:animate?smooth():'auto'});
}
/** Un área con scroll tiene que poder enfocarse para recorrerla con teclado. */
function focusIfScrolls(e){if(e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1)e.tabIndex=0;else e.removeAttribute('tabindex');}
/** Alternativa en texto del grafo. */
function renderDescription(){
  const d=describe(ST.snaps[ST.i]);
  svg.setAttribute('aria-label',`Grafo de commits. ${d.refs}`);
  $('#graphDetail').innerHTML=d.commits.map(c=>`<li>${esc(c)}</li>`).join('');
}

function edgePath(p,c,pi){
  const a=pos(p),b=pos(c);
  if(a.y===b.y)return `M${a.x} ${a.y} L${b.x} ${b.y}`;
  if(pi>0){const sx=b.x-DX;return `M${a.x} ${a.y} L${sx} ${a.y} C${sx+DX/2} ${a.y} ${sx+DX/2} ${b.y} ${b.x} ${b.y}`;}
  const ex=a.x+DX;return `M${a.x} ${a.y} C${a.x+DX/2} ${a.y} ${a.x+DX/2} ${b.y} ${ex} ${b.y} L${b.x} ${b.y}`;
}

function renderGraph(){
  const s=ST.snaps[ST.i],{L,M}=ST;
  const reach=reachable(s),prev=ST.i>0?reachable(ST.snaps[ST.i-1]):null,anim=ST.i>0&&!ST.fresh;ST.fresh=false;ST.lost=[];
  // nodos
  for(const [id,g] of M.nodes)if(!s.commits[id]){g.remove();M.nodes.delete(id);}
  const wantE=new Set();
  Object.values(s.commits).forEach(c=>{
    c.parents.forEach((p,pi)=>{if(!s.commits[p])return;const k=p+'>'+c.id;wantE.add(k);
      let e=M.edges.get(k),isNew=false;
      if(!e){e=el('path',{d:edgePath(s.commits[p],c,pi)},L.edges);M.edges.set(k,e);isNew=true;}
      const lane=pi>0?s.commits[p].lane:c.lane;
      e.setAttribute('class',`edge lane${lane}${reach.has(c.id)?'':' orphan'}${isNew&&anim?' enter':''}`);
    });
    let g=M.nodes.get(c.id),isNew=false;
    if(!g){isNew=true;const {x,y}=pos(c);
      g=el('g',{transform:`translate(${x},${y})`},L.nodes);
      el('circle',{class:'ring',r:16},g);el('circle',{class:'outer',r:20},g);el('circle',{class:'dot',r:15},g);
      const t=el('text',{class:'cid','text-anchor':'middle',dy:'0.35em'},g);t.textContent=c.id;
      const m=el('text',{class:'cmsg','text-anchor':'middle',y:34},g);m.textContent=trunc(c.msg,15);
      if(c.author!=='vos'){const a=el('text',{class:'cauth','text-anchor':'middle',y:47},g);a.textContent=c.author;}
      const cl=el('text',{class:'cloud','text-anchor':'middle',x:17,y:-12},g);cl.textContent='☁';
      const ti=el('title',{},g);ti.textContent=`${c.id}: ${c.msg} (autor: ${c.author})`;
      M.nodes.set(c.id,g);}
    const lost=prev&&prev.has(c.id)&&!reach.has(c.id);if(lost)ST.lost.push(c.id);
    g.setAttribute('class',['node','lane'+c.lane,'k-'+c.kind,reach.has(c.id)?'':'orphan',c.remoteOnly?'remote':'',s.hl.includes(c.id)?'hl':'',lost?'lost':'',isNew&&anim?'enter':''].filter(Boolean).join(' '));
  });
  for(const [k,e] of M.edges)if(!wantE.has(k)){e.remove();M.edges.delete(k);}
  // refs
  const refs=[];
  Object.entries(s.branches).forEach(([n,at])=>refs.push({key:'b:'+n,label:(n===s.head?'HEAD -> ':'')+n,at,kind:n===s.head?'head':'local',o:n===s.head?0:1}));
  Object.entries(s.remotes).forEach(([n,at])=>refs.push({key:'r:'+n,label:n,at,kind:'remote',o:2}));
  refs.sort((a,b)=>a.o-b.o||a.label.localeCompare(b.label));
  const stack={},want=new Set();
  refs.forEach(r=>{
    want.add(r.key);const c=s.commits[r.at];if(!c)return;
    const idx=stack[r.at]=(stack[r.at]??-1)+1;
    const w=r.label.length*6.4+10,{x,y}=pos(c),tx=x-w/2,ty=y-40-idx*REF_H;
    let g=M.refs.get(r.key);
    if(!g){g=el('g',{},L.refs);el('rect',{height:18,rx:9},g);el('text',{y:12.5},g);M.refs.set(r.key,g);
      g.style.transition='none';g.style.transform=`translate(${tx}px,${ty}px)`;g.getBoundingClientRect();g.style.transition='';
      if(anim)g.classList.add('enter');}
    g.setAttribute('class',`ref ${r.kind}${g.classList.contains('enter')?' enter':''}`);
    const rect=g.querySelector('rect'),t=g.querySelector('text');
    rect.setAttribute('width',w);t.setAttribute('x',w/2);t.setAttribute('text-anchor','middle');t.textContent=r.label;
    g.style.transform=`translate(${tx}px,${ty}px)`;
  });
  for(const [k,g] of M.refs)if(!want.has(k)){g.remove();M.refs.delete(k);}
  focusIfScrolls(wrap);follow(anim);
}

function prompt(st){
  if(st.who==='ana')return '<span class="pr ana">ana $</span>';
  if(st.who==='gh')return '<span class="pr gh">github.com ▸</span>';
  return '<span class="pr">$</span>';
}
function outCls(o){return /rejected|error:|fatal:/.test(o)?' rej':/forced update/.test(o)?' frc':'';}
function renderTerm(){
  const {sc,snaps,i}=ST;let h='';
  sc.steps.forEach((st,k)=>{
    const cls=k===i?'cur':k>i?'future':'';
    if(!st.cmd)h+=`<div class="tl ${cls}" data-k="${k}"><span class="cm"># estado inicial</span></div>`;
    else st.cmd.split('\n').forEach(line=>{h+=`<div class="tl ${cls}" data-k="${k}">${prompt(st)}${esc(line)}</div>`;});
    const o=st.out??snaps[k].out;
    if(o&&k<=i)h+=`<pre class="to${outCls(o)}">${esc(o)}</pre>`;
  });
  const t=$('#term');t.innerHTML=h;
  t.scrollTop=t.scrollHeight;focusIfScrolls(t);
}
function renderExplain(){
  const {sc,i}=ST,st=sc.steps[i];
  $('#stepN').textContent=i===0?'Punto de partida':`Paso ${i} de ${sc.steps.length-1}`;
  $('#stepCmd').textContent=st.cmd?(st.who==='gh'?'GitHub: ':st.who==='ana'?'Ana: ':'')+st.cmd.replace(/\n/g,'  &&  '):'';
  $('#stepCmd').hidden=!st.cmd;
  $('#stepD').innerHTML=`<p>${fmt(st.d)}</p>`;
  $('#alert').innerHTML=st.alert?`<div class="alert ${st.alert.t}"><strong>${esc(st.alert.h)}</strong>${fmt(st.alert.m)}</div>`:'';
  renderVerdict();
  let nx='';
  if(i===sc.steps.length-1){
    const n=nextInRoute(sc.id),title=id=>esc(SC.find(s=>s.id===id).title);
    if(n)nx=`Sigue: ${title(n)}.`;
    else if(ST.lv<3)nx=`Llegaste al final de la ruta ${RUTA[ST.lv]}. <button type="button" class="link" data-load="compare">Ver comparativa</button>`;
    else nx='Llegaste al final de la ruta completa.';
    nx=`<div class="next">${scoreLine()}<div>${nx}</div></div>`;
  }
  $('#next').innerHTML=nx;
  renderScNav();
}
/* ---- predicciones: se responde antes de ver el paso y el grafo muestra si acertaste ---- */
/** Pregunta sobre el paso siguiente que todavía no respondiste en esta pasada. */
function pendingQuestion(){
  const q=questionBefore(ST.sc.id,ST.i+1);
  return q&&!(q.at in ST.picks)?q:null;
}
function renderAsk(){
  // en modo reproducir se mira: la pregunta aparecería y se iría sin dar tiempo a leerla
  const q=ST.timer?null:pendingQuestion(),key=q?questionKey(ST.sc.id,q.at):'',box=$('#ask');
  if(box.dataset.key===key)return;
  box.dataset.key=key;
  box.innerHTML=q?`<div class="ask" role="group" aria-labelledby="askQ"><h3>Antes de seguir</h3><p id="askQ">${fmt(q.q)}</p>${
    q.a.map((o,k)=>`<button type="button" data-pick="${k}">${fmt(o.t)}</button>`).join('')}</div>`:'';
}
/** Cuánto hay que desplazar la página para ver la pregunta entera (0 si ya se ve). */
function askHidden(){
  if(!$('#ask').dataset.key)return 0;
  const r=$('#ask').getBoundingClientRect(),limit=narrow.matches?$('#player').getBoundingClientRect().top:innerHeight;
  // en pantallas muy bajas no entra: alcanza con que empiece arriba de todo
  return Math.max(0,Math.ceil(Math.min(r.bottom-limit,r.top)));
}
/** El botón principal no ofrece saltar una pregunta que todavía no se vio. */
function renderNext(){
  const last=ST.i===ST.sc.steps.length-1,nb=$('#bNext'),asking=!!$('#ask').dataset.key,hidden=askHidden()>1;
  const label=last?advanceLabel():!asking?'Siguiente paso ›':hidden?'Ver la pregunta ›':'Saltar pregunta ›';
  if(nb.textContent!==label)nb.textContent=label;
  ST.askNext=asking&&hidden;
  nb.classList.toggle('primary',!asking||hidden);nb.classList.toggle('go',last);
}
/** Botón principal y flecha derecha: ir a la pregunta, al paso o al escenario siguiente. */
function next(){
  stop();renderAsk();
  const hidden=askHidden();
  if(hidden>1){scrollBy({top:hidden,behavior:smooth()});renderNext();}
  // el botón todavía decía "Ver la pregunta": se cumple eso, no se la saltea
  else if(ST.askNext)renderNext();
  else if(ST.i<ST.sc.steps.length-1)go(ST.i+1);
  else advance();
}
/** Devolución de lo que respondiste antes de llegar a este paso. */
function renderVerdict(){
  const q=questionBefore(ST.sc.id,ST.i),o=q&&q.a[ST.picks[q.at]];
  $('#verdict').innerHTML=!o?'':o.ok?`<p class="hit">✓ Acertaste: ${fmt(o.t)}</p>`
    :`<div class="alert info"><strong>No era eso</strong>Respondiste «${fmt(o.t)}». ${fmt(o.why)}</div>`;
}
function pick(k){
  const q=pendingQuestion();if(!q)return;
  ST.picks[q.at]=k;
  if(q.a[k].ok&&!ST.hits.has(questionKey(ST.sc.id,q.at))){
    ST.hits.add(questionKey(ST.sc.id,q.at));undo=null;save();renderNav();renderProgress();
  }
  // la opción que tenía el foco desaparece: seguir desde el botón principal
  $('#bNext').focus({preventScroll:true});
  go(q.at);
}
/** Cierre del escenario: cómo te fue y, si queda algo por acertar, cómo volver a intentarlo. */
function scoreLine(){
  const qs=QUESTIONS[ST.sc.id],seen=qs.filter(q=>q.at in ST.picks),ok=seen.filter(q=>q.a[ST.picks[q.at]].ok).length;
  const again=t=>` <button type="button" class="link" data-load="${ST.sc.id}">${t}</button>`;
  const total=qs.length===1?'la predicción':`las ${qs.length} predicciones`;
  if(ok===qs.length)return `<p class="hit">Escenario practicado: acertaste ${total}.</p>`;
  if(seen.length)return `<p>${ok?`Acertaste ${ok} de ${qs.length} predicciones.`:qs.length===1?'Esta predicción quedó para repasar.':'Estas predicciones quedaron para repasar.'}${again('Intentar de nuevo')}</p>`;
  return isPracticed(ST.sc.id,ST.hits)?'<p class="hit">Escenario ya practicado.</p>':`<p>Escenario visto.${again('Practicarlo con preguntas')}</p>`;
}
function renderArea(){
  const a=$('#area');if(!ST.sc.showArea){a.hidden=true;return;}
  a.hidden=false;const s=ST.snaps[ST.i],hc=s.commits[s.branches[s.head]];
  const files=l=>l.length?l.map(f=>`<span class="file">${esc(f)}</span>`).join(''):'<span class="empty">vacío</span>';
  const box=(on,title,hint,body)=>`<div class="abox${on?' has':''}"><h3>${title}</h3><small>${hint}</small><div>${body}</div></div>`;
  a.innerHTML=box(s.area.wd.length,'Working directory','Lo que modificaste en disco',files(s.area.wd))
    +box(s.area.idx.length,'Staging (índice)','Lo que entra en el próximo commit',files(s.area.idx))
    +box(false,'Repositorio (HEAD)',`Último commit de ${esc(s.head)}`,`<span class="file">${esc(hc.id)}</span><span class="empty">${esc(hc.msg)}</span>`);
}
const icon=d=>`<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">${d}</svg>`;
const ICON={
  Reproducir:icon('<path d="M5 3l10 6-10 6z" fill="currentColor"/>'),
  Pausar:icon('<path d="M4 3h3.5v12H4zM10.5 3H14v12h-3.5z" fill="currentColor"/>'),
  Repetir:icon('<path d="M14.5 9a5.5 5.5 0 1 1-1.7-4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M13.6 1.5v4.4H9.2z" fill="currentColor"/>'),
};
function renderControls(){
  const {sc,i}=ST,n=sc.steps.length;
  const last=i===n-1,nb=$('#bNext');
  // un botón que se deshabilita pierde el foco: antes se lo pasamos al principal
  if(i===0&&document.activeElement===$('#bPrev'))nb.focus();
  $('#bPrev').disabled=i===0;
  renderAsk();renderNext();
  const pl=$('#bPlay'),mode=ST.timer?'Pausar':last?'Repetir':'Reproducir';
  if(pl.title!==mode){pl.title=mode;pl.setAttribute('aria-label',mode);pl.innerHTML=ICON[mode];}
  // los puntos se crean una vez por escenario y después solo cambian de estado, así no pierden el foco
  const dots=$('#dots');
  if(dots.dataset.sc!==sc.id){dots.dataset.sc=sc.id;dots.innerHTML=sc.steps.map((_,k)=>`<button type="button" data-k="${k}" aria-label="${k?`Ir al paso ${k}`:'Ir al inicio'}">${k}</button>`).join('');}
  [...dots.children].forEach((b,k)=>{b.className=k===i?'now':k<i?'done':'';if(k===i)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');});
}
function markDone(){
  if(ST.i===ST.sc.steps.length-1&&!ST.done.has(ST.sc.id)){ST.done.add(ST.sc.id);undo=null;save();renderNav();renderProgress();}
}
function render(){renderGraph();renderDescription();renderTerm();renderExplain();renderArea();renderControls();}
function go(k){
  const n=ST.sc.steps.length;k=Math.max(0,Math.min(n-1,k));
  if(k<ST.i-1||k>ST.i+1){ST.i=k;initSvg();}else ST.i=k;
  // al saltar hacia atrás o adelante varios pasos, se redibuja de cero para evitar animaciones engañosas
  render();markDone();syncUrl();reveal();
}
/**
 * En pantallas chicas no entra todo a la vez. Al cambiar de paso, el grafo tiene
 * que verse (si quedó tapado arriba, vuelve) y, sin perderlo, lo más posible de
 * la explicación, que puede estar debajo de los controles fijos.
 */
function reveal(){
  if(!narrow.matches)return;
  const hidden=$('#explain').getBoundingClientRect().bottom-(innerHeight-$('#player').offsetHeight);
  const room=$('#stage').getBoundingClientRect().top;
  const top=room<0?room:Math.min(Math.max(hidden,0),room);
  if(top)scrollBy({top,behavior:smooth()});
  renderNext(); // el evento scroll llega un cuadro después
}
function stop(){if(ST.timer){clearInterval(ST.timer);ST.timer=null;}}
function play(){
  if(ST.timer){stop();renderControls();return;}
  if(ST.i===ST.sc.steps.length-1)go(0);
  ST.timer=setInterval(()=>{if(ST.i>=ST.sc.steps.length-1){stop();renderControls();return;}go(ST.i+1);},CONFIG.autoplayMs);
  renderControls();
}

function renderInfo(sc){
  $('#scGroup').textContent=sc.group;$('#scTitle').textContent=sc.title;$('#scWhat').innerHTML=fmt(sc.what);
  $('#scRisk').innerHTML=sc.risk==='none'?'':`<span class="badge r-${sc.risk}"><b>${RISK[sc.risk]}</b></span>`;
  $('#badges').innerHTML=`<span class="badge">Reescribe historia: <b>${esc(sc.rewrites)}</b></span><span class="badge">Force push: <b>${esc(sc.force)}</b></span>`;
  renderLegend();
  const I=sc.info;
  $('#info').innerHTML=`<section class="pros"><h3>${sc.id==='basics'?'Ideas clave':'Pros'}</h3><ul>${I.pros.map(x=>`<li>${fmt(x)}</li>`).join('')}</ul></section>
  <section class="cons"><h3>${sc.id==='basics'?'Errores comunes':'Contras'}</h3><ul>${I.cons.map(x=>`<li>${fmt(x)}</li>`).join('')}</ul></section>
  <section class="when"><h3>Cuándo usarlo</h3><p>${fmt(I.when)}</p></section>`;
}

/** La leyenda explica solo los símbolos que aparecen en este escenario. */
function renderLegend(){
  const used={};
  ST.snaps.forEach(s=>{const reach=reachable(s);if(Object.keys(s.remotes).length)used.remote=true;
    Object.values(s.commits).forEach(c=>{if(c.kind==='merge')used.merge=true;if(c.remoteOnly&&reach.has(c.id))used.remoteOnly=true;if(!reach.has(c.id))used.orphan=true;});});
  document.querySelectorAll('#legend [data-if]').forEach(e=>{e.hidden=!used[e.dataset.if];});
}

function renderCompare(){
  const rows=[
    ['ff','Merge fast-forward','n:No','n:No','Lineal','n:Sí','Ramas cortas sin divergencia'],
    ['merge','Merge sin rebase','n:No','n:No','Ramificada, con merge commits','n:Sí','Ramas compartidas, trazabilidad'],
    ['rebase','Rebase + fast-forward','y:Sí, la rama','m:Si estaba pusheada','Lineal','y:No','Ramas personales'],
    ['rebase-noff','Rebase + --no-ff','y:Sí, la rama','m:Si estaba pusheada','Semi-lineal (burbujas)','y:No','Lineal pero agrupado por feature'],
    ['squash','Squash merge','m:En la práctica','n:No','Lineal, 1 commit por feature','n:Sí, sobre main','PRs con commits desprolijos'],
    ['pull-merge','git pull (merge)','n:No','n:No','Merges triviales','n:Sí','Equipos sin reescritura'],
    ['pull-rebase','git pull --rebase','m:Solo local','n:No','Lineal','n:Sí','Sincronizar con el remoto'],
    ['cherry','Cherry-pick','n:No (copia)','n:No','Duplica commits','n:Sí','Hotfix y backports'],
    ['revert','Revert','n:No','n:No','Agrega un commit inverso','n:Sí','Deshacer algo público'],
    ['reset','Reset','y:Sí','m:Si estaba pusheado','Recorta la punta','y:No','Deshacer algo local'],
    ['force','push --force','y:Sí, en GitHub','y:Es el force','Lo que tenga tu copia local','y:No','Solo ramas 100% tuyas'],
    ['lease','--force-with-lease','y:Sí, en GitHub','m:Con verificación','Lo que tenga tu copia, si nadie pusheó','m:Con cuidado','Cualquier force necesario'],
    ['pr-merge','PR: merge commit','n:No','n:No','Ramificada','n:Sí','Default de GitHub'],
    ['pr-squash','PR: squash','m:En la práctica','n:No','Lineal, 1 commit por PR','n:Sí','Repos open source, PRs chicos'],
    ['pr-rebase','PR: rebase','y:Sí (nuevos SHAs)','n:No','Lineal','n:Sí','Commits atómicos y cuidados'],
  ];
  const vis=rows.filter(r=>LEVEL[r[0]]<=ST.lv);
  const cell=v=>{const [k,t]=v.split(':');return `<td><span class="${k}">${esc(t)}</span></td>`;};
  $('#compare').innerHTML=`<p class="grp">Resumen</p><h2 tabindex="-1">Comparativa general</h2>
  <p class="what">Operaciones de la ruta ${RUTA[ST.lv]}${ST.lv<3?' (cambiá de nivel en la ruta para ver más)':''}. Tocá el nombre para ver la animación.</p>
  <div class="tbl-wrap" tabindex="0" role="region" aria-label="Tabla comparativa"><table><thead><tr><th>Operación</th><th>Reescribe historia</th><th>Requiere force push</th><th>Forma de la historia</th><th>Seguro en ramas compartidas</th><th>Ideal para</th></tr></thead><tbody>
  ${vis.map(r=>`<tr><td><button type="button" data-go="${r[0]}">${esc(r[1])}</button></td>${cell(r[2])}${cell(r[3])}<td>${esc(r[4])}</td>${cell(r[5])}<td>${esc(r[6])}</td></tr>`).join('')}
  </tbody></table></div>
  <div class="rules">
    <div><h3>Regla de oro</h3><p>No reescribas historia que otra persona ya bajó. Rebase, reset, amend y force son libres solo en commits que nadie más tiene.</p></div>
    <div><h3>En main</h3><p>Merge, squash o revert. Nunca reset ni force push: activá branch protection en GitHub para que sea imposible.</p></div>
    <div><h3>En tu rama</h3><p>Rebaseá libremente sobre main para ponerte al día, y pusheá con <code>--force-with-lease --force-if-includes</code>.</p></div>
  </div>
  <div class="decide"><h3>Cómo elegir la estrategia de merge de un equipo</h3><ol>
    <li>¿Necesitás saber exactamente qué se revisó y cuándo se integró? Merge commit.</li>
    <li>¿Querés main legible como changelog y los PRs suelen tener commits desprolijos? Squash and merge.</li>
    <li>¿El equipo escribe commits atómicos y quiere historia lineal? Rebase and merge, o rebase + --no-ff si querés ver los límites de cada feature.</li>
    <li>Sea cual sea, configurá <code>pull.rebase true</code> para sincronizar sin merges triviales.</li>
  </ol></div>`;
}

/** Refleja escenario y paso en la URL. Cambiar de escenario suma al historial; cambiar de paso, no. */
function syncUrl(push){
  const h=toHash(ST.sc.id,ST.i);if(location.hash===h)return;
  try{history[push?'pushState':'replaceState'](null,'',h);}catch(e){}
}
/** @param {{step?:number, push?:boolean}} o push:false al venir de la URL, para no duplicar el historial */
function load(id,{step=0,push=true}={}){
  stop();const sc=SC.find(s=>s.id===id)||SC[0];ST.sc=sc;ST.i=step;ST.picks={};
  markCurrent();document.title=`${sc.title} · Git en movimiento`;
  $('#scenario').hidden=!!sc.compare;$('#compare').hidden=!sc.compare;
  if(sc.compare){renderCompare();announce('Comparativa general');}
  else{
    ST.snaps=build(sc);initSvg();renderInfo(sc);render();
    announce(`${$('#scPos').textContent}: ${sc.title}`);
  }
  store.set('scenario',id);syncUrl(push);
}
/** Abre lo que pide la URL. Si el escenario es de un nivel más alto, muestra esa ruta. */
function openHash(){
  const to=fromHash(location.hash);if(!to)return false;
  if(LEVEL[to.id]>ST.lv){ST.lv=LEVEL[to.id];renderNav();renderProgress();}
  load(to.id,{step:to.step,push:false});return true;
}

// ruta y navegación
// done: escenarios vistos hasta el final. hits: predicciones acertadas alguna vez
ST.lv=1;ST.done=new Set();ST.hits=new Set();
ST.lv=+store.get('level')||1;if(!LV_NAME[ST.lv])ST.lv=1;
try{ST.done=new Set(JSON.parse(store.get('done')||'[]'));}catch(e){ST.done=new Set();}
try{ST.hits=new Set(JSON.parse(store.get('hits')||'[]'));}catch(e){ST.hits=new Set();}
function save(){store.set('level',ST.lv);store.set('done',JSON.stringify([...ST.done]));store.set('hits',JSON.stringify([...ST.hits]));}
/** Progreso borrado por el último reinicio; null si no hay nada para deshacer. */
let undo=null;
const visible=()=>ROUTE.filter(id=>LEVEL[id]<=ST.lv);
function nextInRoute(id){const v=visible(),k=v.indexOf(id);return k>=0&&k<v.length-1?v[k+1]:null;}
function prevInRoute(id){const v=visible(),k=v.indexOf(id);return k>0?v[k-1]:null;}
/** Texto del botón principal cuando terminaste el escenario. */
function advanceLabel(){
  if(nextInRoute(ST.sc.id))return 'Siguiente escenario ›';
  return ST.lv<3?`Ruta ${RUTA[ST.lv+1]} ›`:'Ver comparativa ›';
}
/** Avanza al próximo escenario de la ruta; al final de un nivel, sube de nivel. */
function advance(){
  const n=nextInRoute(ST.sc.id);
  if(n)load(n);
  else if(ST.lv<3){setLevel(ST.lv+1);load(firstPending());}
  else load('compare');
  toTop();
}
/** Al cambiar de escenario: en pantallas chicas salta el encabezado para llegar antes al grafo. */
function toTop(){scrollTo({top:narrow.matches?$('main').offsetTop:0,behavior:smooth()});}
/** Lleva el foco al título cuando el botón que se tocó deja de existir. */
function focusTitle(){(ST.sc.compare?$('#compare h2'):$('#scTitle')).focus({preventScroll:true});}
/** Navegador de escenarios en la cabecera: ‹ 3 de 6 › */
function renderScNav(){
  const v=visible(),k=v.indexOf(ST.sc.id),p=prevInRoute(ST.sc.id),n=nextInRoute(ST.sc.id);
  $('#scPos').innerHTML=`<span class="word">Escenario </span>${k+1} de ${v.length}`;
  const a=document.activeElement;
  if(!p&&a===$('#scPrev'))$('#scNext').focus();else if(!n&&a===$('#scNext'))$('#scPrev').focus();
  $('#scPrev').disabled=!p;$('#scNext').disabled=!n;
  $('#scPrev').title=p?SC.find(s=>s.id===p).title:'';$('#scNext').title=n?SC.find(s=>s.id===n).title:'';
}
/** Por dónde seguir: lo que no viste, después lo que no practicaste. */
const firstPending=()=>{const v=visible();return v.find(id=>!ST.done.has(id))||v.find(id=>!isPracticed(id,ST.hits))||v[0];};
function markCurrent(){
  const id=ST.sc?ST.sc.id:null;
  document.querySelectorAll('#nav button').forEach(b=>b.setAttribute('aria-current',b.dataset.id===id?'true':'false'));
  // la lista tiene scroll propio en escritorio: que el escenario actual siempre se vea
  const b=$('#nav [aria-current="true"]');if(!b)return;
  const panel=$('#routePanel'),p=panel.getBoundingClientRect(),q=b.getBoundingClientRect();
  const end=Math.min(p.bottom,innerHeight);
  if(q.top<p.top)panel.scrollTop+=q.top-p.top-40;else if(q.bottom>end)panel.scrollTop+=q.bottom-end+40;
}
function renderNav(){
  let h='',n=0;
  for(let lv=1;lv<=ST.lv;lv++){
    const ids=ROUTE.filter(id=>LEVEL[id]===lv);
    h+=`<h2>${LV_NAME[lv]}</h2>`;
    ids.forEach(id=>{n++;const s=SC.find(x=>x.id===id),st=isPracticed(id,ST.hits)?'practicado':ST.done.has(id)?'visto':'';
      h+=`<button type="button" data-id="${id}"><span class="num ${st}" aria-hidden="true">${st?'✓':n}</span><span>${esc(s.title)}</span>${st?`<span class="sr-only">, ${st}</span>`:''}</button>`;});
  }
  h+=`<h2>Resumen</h2><button type="button" data-id="compare"><span class="num sum" aria-hidden="true">Σ</span>Comparativa general</button>`;
  $('#nav').innerHTML=h;markCurrent();
}
function renderProgress(){
  const v=visible(),pr=v.filter(id=>isPracticed(id,ST.hits)).length;
  const d=v.filter(id=>ST.done.has(id)||isPracticed(id,ST.hits)).length,pct=x=>x/v.length*100+'%';
  $('#progTxt').innerHTML=`<span><i class="visto"></i>Vistos <b>${d}/${v.length}</b></span><span><i class="practicado"></i>Practicados <b>${pr}/${v.length}</b></span>`;
  $('#menuTxt').textContent=`Ruta ${RUTA[ST.lv]}: ${d} de ${v.length} vistos`;
  $('#progSeen').style.width=pct(d);$('#progBar').style.width=pct(pr);
  document.querySelectorAll('.lv button').forEach(b=>{const on=+b.dataset.lv===ST.lv;b.setAttribute('aria-checked',on?'true':'false');b.tabIndex=on?0:-1;});
  const r=$('#progReset');r.hidden=!undo&&!ST.done.size&&!ST.hits.size;r.textContent=undo?'Deshacer reinicio':'Reiniciar progreso';
}
function setLevel(lv){
  ST.lv=lv;save();renderNav();renderProgress();
  if(!ST.sc)return;
  if(ST.sc.compare)renderCompare();
  else if(LEVEL[ST.sc.id]>lv)load(firstPending());
  else renderExplain();
}
document.querySelector('.lv').addEventListener('click',e=>{const b=e.target.closest('[data-lv]');if(b)setLevel(+b.dataset.lv);});
// grupo de radios: las flechas cambian de nivel, no de paso
document.querySelector('.lv').addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey)return;
  const d={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];if(!d)return;
  e.preventDefault();setLevel((ST.lv-1+d+3)%3+1);$(`.lv [data-lv="${ST.lv}"]`).focus();
});
$('#progReset').onclick=()=>{
  if(undo){
    const u=undo;undo=null;ST.done=u.done;ST.hits=u.hits;setLevel(u.lv);load(u.id);announce('Progreso restaurado');
  }else{
    undo={done:ST.done,hits:ST.hits,lv:ST.lv,id:ST.sc.id};ST.done=new Set();ST.hits=new Set();save();renderNav();renderProgress();load(visible()[0]);
    announce('Progreso reiniciado. Podés deshacerlo con el mismo botón.');
  }
};
/** Panel de la ruta: siempre visible en escritorio, desplegable en pantallas chicas. */
function menu(open){$('#menuBtn').setAttribute('aria-expanded',open?'true':'false');$('#routePanel').classList.toggle('open',open);}
$('#menuBtn').onclick=()=>menu($('#menuBtn').getAttribute('aria-expanded')!=='true');
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#menuBtn').getAttribute('aria-expanded')==='true'){menu(false);$('#menuBtn').focus();}});
$('#nav').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  menu(false);load(b.dataset.id);
  if(narrow.matches)focusTitle();
  toTop();
});
$('#next').addEventListener('click',e=>{const b=e.target.closest('button');if(b){load(b.dataset.load);focusTitle();toTop();}});
$('#ask').addEventListener('click',e=>{const b=e.target.closest('[data-pick]');if(b)pick(+b.dataset.pick);});
let copyTimer;
$('#copyBtn').onclick=async()=>{
  let msg='Enlace copiado';
  try{await navigator.clipboard.writeText(location.href);}catch(e){msg='Copialo de la barra de direcciones';}
  $('#copyBtn').textContent=msg;announce(msg);
  clearTimeout(copyTimer);copyTimer=setTimeout(()=>{$('#copyBtn').textContent='Copiar enlace';},2500);
};
renderNav();renderProgress();
$('#bNext').onclick=next;
$('#scPrev').onclick=()=>{const p=prevInRoute(ST.sc.id);if(p)load(p);};
$('#scNext').onclick=()=>{const n=nextInRoute(ST.sc.id);if(n)load(n);};
$('#bPrev').onclick=()=>{stop();go(ST.i-1);};
$('#bPlay').onclick=play;
$('#dots').addEventListener('click',e=>{const b=e.target.closest('button');if(b){stop();go(+b.dataset.k);}});
$('#term').addEventListener('click',e=>{const l=e.target.closest('.tl');if(l&&!l.classList.contains('future')){stop();go(+l.dataset.k);}});
$('#compare').addEventListener('click',e=>{const b=e.target.closest('[data-go]');if(b){load(b.dataset.go);focusTitle();toTop();}});
document.addEventListener('keydown',e=>{
  // no pisar atajos del navegador (Alt+← es "volver"), ni controles que ya usan las flechas
  if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
  if(e.target.closest('select,input,textarea,#graphWrap[tabindex]')||ST.sc?.compare)return;
  if(e.key==='ArrowRight'){
    // con la tecla apretada se llega al final, pero no se salta de escenario
    if(e.repeat&&ST.i===ST.sc.steps.length-1){e.preventDefault();return;}
    next();e.preventDefault();}
  else if(e.key==='ArrowLeft'){stop();go(ST.i-1);e.preventDefault();}
  else if(e.key===' '&&!e.target.closest('button')){play();e.preventDefault();}
});
wrap.addEventListener('scroll',pinLaneTags,{passive:true});
window.addEventListener('scroll',()=>{if(!ST.sc.compare)renderNext();},{passive:true});
window.addEventListener('resize',()=>{if(ST.sc.compare)return;fitGraph();focusIfScrolls(wrap);focusIfScrolls($('#term'));follow(false);renderNext();});
// tema
(function(){
  const t=store.get('theme');
  if(t)document.documentElement.dataset.theme=t;
  $('#themeBtn').onclick=()=>{
    const dark=document.documentElement.dataset.theme?document.documentElement.dataset.theme==='dark':matchMedia('(prefers-color-scheme: dark)').matches;
    const n=dark?'light':'dark';document.documentElement.dataset.theme=n;store.set('theme',n);
  };
})();
window.addEventListener('popstate',()=>{if(!openHash())load(firstPending(),{push:false});});
// la URL manda; si no dice nada, se sigue donde quedaste
if(!openHash()){
  const start=store.get('scenario');
  load(start&&(start==='compare'||LEVEL[start]<=ST.lv)?start:firstPending(),{push:false});
}
})();
