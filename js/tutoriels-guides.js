// Tutoriels guidés : le vrai site s'affiche dans un cadre de navigateur,
// une voix explique chaque étape, un encadré et une flèche montrent l'élément,
// et le curseur se déplace puis clique. Chaque étape a son propre fichier audio :
// l'image attend la voix et la voix attend l'image, elles restent synchronisées.

const VERSION='v2-20261130';
const DESKTOP={width:1280,height:800};
const MOBILE={width:420,height:760};

function el(parent,tag,cls,text){
 const node=document.createElement(tag);
 if(cls)node.className=cls;
 if(text!==undefined)node.textContent=text;
 if(parent)parent.append(node);
 return node;
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

function waitForTarget(doc,selector,timeout=9000){
 return new Promise(resolve=>{
  const visible=()=>{const t=doc.querySelector(selector);return t&&t.getClientRects().length?t:null;};
  const found=visible();
  if(found){resolve(found);return;}
  const observer=new MutationObserver(()=>{const t=visible();if(t){clearTimeout(deadline);observer.disconnect();resolve(t);}});
  const deadline=setTimeout(()=>{observer.disconnect();resolve(doc.querySelector(selector));},timeout);
  observer.observe(doc.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','class','style']});
 });
}

function showDemo(doc,path){
 if(path.startsWith('demander-un-livre.html')){
  const member=doc.getElementById('request-member');
  if(member)member.hidden=false;
  for(const id of ['request-form']){const node=doc.getElementById(id);if(node)node.hidden=false;}
  const history=doc.querySelector('.request-history-card');
  if(history){history.hidden=false;history.closest('[hidden]')?.removeAttribute('hidden');}
 }
 if(path.startsWith('journaux.html')){
  for(const id of ['journal-builder','journal-collection-form']){const node=doc.getElementById(id);if(node)node.hidden=false;}
  const candidates=doc.getElementById('journal-candidates');
  if(candidates&&!candidates.children.length){
   for(const title of ['La Ferme des animaux (exemple)','Le Jeu de l’amour et du hasard (exemple)']){
    const label=el(candidates,'label','',' '+title);
    const box=document.createElement('input');box.type='checkbox';box.checked=true;label.prepend(box);
   }
  }
 }
}

let pauseOthers=()=>{};

function makeGuide(host,guide,name){
 host.replaceChildren();
 host.classList.add('tg');
 const steps=guide.steps;
 const audio=el(host,'audio','');audio.hidden=true;audio.preload='auto';

 // Barre de navigateur : on voit toujours sur quelle page on se trouve.
 const browser=el(host,'div','tg-browser');
 const dots=el(browser,'span','tg-dots');dots.innerHTML='<i></i><i></i><i></i>';
 const address=el(browser,'span','tg-address');
 const where=el(browser,'span','tg-where');
 const counter=el(browser,'span','tg-counter');

 const stage=el(host,'div','tg-stage');
 const zoom=el(stage,'div','tg-zoom');
 const overlay=el(zoom,'div','tg-overlay');overlay.setAttribute('aria-hidden','true');
 const box=el(overlay,'div','tg-box');
 const pointerLayer=el(stage,'div','tg-overlay tg-pointer-layer');pointerLayer.setAttribute('aria-hidden','true');
 const callout=el(pointerLayer,'div','tg-callout');
 const calloutText=el(callout,'span','tg-callout-text');
 const cursor=el(pointerLayer,'div','tg-cursor');
 cursor.innerHTML='<svg viewBox="0 0 24 24" width="30" height="30"><path d="M4 2l15 11-6.5 1.2L16 21l-3 1.4-3.4-6.8L4 20z" fill="#fff" stroke="#3b1430" stroke-width="1.6" stroke-linejoin="round"/></svg><span class="tg-ripple"></span>';
 const start=el(stage,'button','tg-start');start.type='button';
 start.innerHTML='<span>▶</span> Lancer le tutoriel';

 const caption=el(host,'p','tg-caption');caption.setAttribute('aria-live','polite');
 const bar=el(host,'div','tg-controls');
 const play=el(bar,'button','tg-play','▶');
 const previous=el(bar,'button','','‹');previous.setAttribute('aria-label','Étape précédente');
 const next=el(bar,'button','','›');next.setAttribute('aria-label','Étape suivante');
 const track=el(bar,'div','tg-track');
 const stepDots=steps.map((step,index)=>{
  const dot=el(track,'button','tg-step');dot.type='button';
  dot.setAttribute('aria-label','Étape '+(index+1)+' : '+step.label);
  dot.onclick=()=>goTo(index,playing);
  return dot;
 });
 const full=el(bar,'button','','⛶');full.setAttribute('aria-label','Plein écran');
 for(const button of bar.querySelectorAll('button'))button.type='button';
 const status=el(host,'p','tg-status');status.setAttribute('role','status');

 let zoomLevel=1,zoomX=0,zoomY=0;
 const mapped=b=>b&&({left:zoomX+(b.left-zoomX)*zoomLevel,top:zoomY+(b.top-zoomY)*zoomLevel,width:b.width*zoomLevel,height:b.height*zoomLevel});
 let stage_=0,generation=0,playing=false,iframe=null,iframePath='',target=null,lastHref='',frame=DESKTOP,words=[];
 const frameSize=()=>stage.clientWidth&&stage.clientWidth<600?MOBILE:DESKTOP;

 function scale(){return stage.clientWidth/frame.width;}
 function layoutFrame(){
  frame=frameSize();
  stage.style.aspectRatio=frame.width+'/'+frame.height;
  if(iframe){
   iframe.style.width=frame.width+'px';
   iframe.style.height=frame.height+'px';
   iframe.style.transform='scale('+scale()+')';
  }
  place();
 }
 function targetBox(){
  if(!target)return null;
  const r=target.getBoundingClientRect();
  const left=Math.max(0,r.left),top=Math.max(0,r.top);
  const right=Math.min(frame.width,r.right),bottom=Math.min(frame.height,r.bottom);
  if(right<=left||bottom<=top)return null;
  const s=scale();
  return {left:left*s,top:top*s,width:(right-left)*s,height:(bottom-top)*s};
 }
 function place(){
  const raw=targetBox();
  overlay.classList.toggle('tg-hidden',!raw);
  pointerLayer.classList.toggle('tg-hidden',!raw);
  if(!raw)return;
  const pad=6;
  Object.assign(box.style,{left:(raw.left-pad)+'px',top:(raw.top-pad)+'px',width:(raw.width+pad*2)+'px',height:(raw.height+pad*2)+'px'});
  const b=mapped(raw);
  // La bulle se place sous l'encadré, ou au-dessus s'il n'y a pas la place.
  const below=b.top+b.height+70<stage.clientHeight;
  callout.classList.toggle('tg-above',!below);
  const cw=callout.offsetWidth||220;
  const x=Math.min(Math.max(8,b.left+b.width/2-cw/2),stage.clientWidth-cw-8);
  callout.style.left=x+'px';
  const ch=callout.offsetHeight||40;
  let top=below?b.top+b.height+pad+14:b.top-pad-14-ch;
  if(top<8||top+ch>stage.clientHeight-8){top=Math.min(Math.max(8,b.top+12),stage.clientHeight-ch-8);callout.classList.add('tg-inside');}
  else callout.classList.remove('tg-inside');
  callout.style.top=top+'px';
  callout.style.setProperty('--arrow',Math.min(Math.max(18,b.left+b.width/2-x),cw-18)+'px');
 }
 function cursorTo(x,y){cursor.style.left=x+'px';cursor.style.top=y+'px';}
 function cursorToTarget(){
  const b=mapped(targetBox());
  if(b)cursorTo(b.left+Math.min(b.width*.5,b.width-6),b.top+Math.min(b.height*.6,b.height-4));
 }
 function setZoom(z,x,y){
  zoomLevel=z;zoomX=x;zoomY=y;
  zoom.style.transformOrigin=x+'px '+y+'px';
  zoom.style.transform=z===1?'':'scale('+z+')';
  place();cursorToTarget();
 }
 function zoomOnTarget(){
  const b=targetBox();
  if(!b||frame===MOBILE){setZoom(1,0,0);return;}
  const ratio=Math.max(b.width/stage.clientWidth,b.height/stage.clientHeight);
  const z=ratio<.12?1.5:ratio<.3?1.28:ratio<.55?1.12:1;
  setZoom(z,b.left+b.width/2,b.top+b.height/2);
 }
 function setCaption(text){
  caption.replaceChildren();
  words=text.split(/(\s+)/).map(part=>el(caption,'span',/\s+/.test(part)?'':'tg-word',part));
 }
 function karaoke(){
  if(!audio.duration)return;
  const spoken=words.filter(w=>w.className.includes('tg-word'));
  const progress=Math.min(1,(audio.currentTime-.2)/Math.max(.5,audio.duration-.5));
  const count=Math.round(progress*spoken.length);
  spoken.forEach((word,index)=>word.classList.toggle('tg-said',index<count));
 }
 audio.addEventListener('timeupdate',karaoke);

 function updateChrome(step){
  address.textContent='entre-les-lignes › '+step.page;
  where.textContent='Vous êtes ici : '+step.page;
  counter.textContent='Étape '+(stage_+1)+' / '+steps.length;
  stepDots.forEach((dot,index)=>{dot.classList.toggle('tg-done',index<stage_);dot.classList.toggle('tg-current',index===stage_);});
  previous.disabled=stage_===0;
  next.disabled=stage_===steps.length-1;
  play.textContent=playing?'Ⅱ':'▶';
  play.setAttribute('aria-label',playing?'Mettre en pause':'Lire le tutoriel');
 }
 function resolvePath(step){
  if(step.path!=='@previous')return step.path;
  try{
   const url=new URL(lastHref,location.href);
   if(url.origin===location.origin)return url.pathname.split('/').pop()+url.search;
  }catch{}
  return 'livre.html?id=notices-marivaux-jeu-amour-hasard';
 }
 function loadPage(path,demo){
  if(iframe&&iframePath===path+(demo?'#demo':''))return Promise.resolve(iframe.contentDocument);
  iframe?.remove();
  iframe=document.createElement('iframe');
  iframe.title='Aperçu du site pour la démonstration';
  iframe.setAttribute('tabindex','-1');
  iframe.setAttribute('sandbox',demo?'allow-same-origin':'allow-same-origin allow-scripts');
  iframePath=path+(demo?'#demo':'');
  const loaded=new Promise(resolve=>iframe.addEventListener('load',()=>resolve(iframe.contentDocument),{once:true}));
  iframe.src=path;
  zoom.prepend(iframe);
  layoutFrame();
  return loaded;
 }
 async function typeInto(input,text,token){
  if(!input||!('value' in input))return;
  input.value='';
  for(const char of text){
   if(token!==generation)return;
   input.value+=char;
   await wait(55);
  }
 }
 function selectSample(doc){
  const spans=[...doc.querySelectorAll('#pdf-text-layer span[role="presentation"]')];
  const sample=spans.reduce((best,span)=>span.textContent.trim().length>(best?.textContent.trim().length||0)?span:best,null);
  if(!sample)return null;
  const selection=doc.defaultView.getSelection();
  selection?.removeAllRanges();
  const range=doc.createRange();range.selectNodeContents(sample);selection?.addRange(range);
  const save=doc.getElementById('save-selection');if(save)save.disabled=false;
  return sample;
 }

 async function render(token){
  const step=steps[stage_];
  updateChrome(step);
  setCaption(step.say);
  status.textContent='';
  overlay.classList.add('tg-hidden');
  pointerLayer.classList.add('tg-hidden');
  stage.classList.remove('tg-clicking');
  setZoom(1,0,0);
  calloutText.textContent=step.label;
  const path=resolvePath(step);
  const doc=await loadPage(path,step.demo);
  if(token!==generation||!doc?.body)return false;
  if(step.demo)showDemo(doc,path);
  let found=await waitForTarget(doc,step.selector);
  if(token!==generation)return false;
  if(step.action==='select'&&found)found=selectSample(doc)||found;
  target=found;
  if(!target){status.textContent='Cet élément de la page n’a pas pu s’afficher. Passe à l’étape suivante.';return true;}
  const tall=target.getBoundingClientRect().height>frame.height*.8;
  target.scrollIntoView({block:tall?'start':'center',inline:'nearest',behavior:'instant'});
  if(tall)doc.defaultView.scrollBy(0,-40);
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  if(token!==generation)return false;
  doc.defaultView.onscroll=place;
  if('disabled' in target)target.disabled=false;
  place();
  overlay.classList.remove('tg-hidden');
  pointerLayer.classList.remove('tg-hidden');
  // On montre d'abord la page entière, puis on zoome doucement sur l'élément.
  await wait(350);
  cursorToTarget();
  setTimeout(()=>{if(token===generation){zoomOnTarget();}},1100);
  return true;
 }

 async function runStep(token){
  const ok=await render(token);
  if(!ok||token!==generation)return;
  const step=steps[stage_];
  if(!playing)return;
  audio.src='videos/narration/v2/'+name+'-'+(stage_+1)+'.mp3?v='+VERSION;
  const typing=step.action==='type'?wait(1300).then(()=>typeInto(target,step.text||'',token)):null;
  try{await audio.play();}
  catch{
   if(token!==generation)return;
   pause();
   status.textContent='Appuie sur ▶ pour lancer la voix.';
   return;
  }
  await new Promise(resolve=>{audio.onended=resolve;});
  if(typing)await typing;
  if(token!==generation||!playing)return;
  // Le geste arrive à la fin de la phrase : la voix et l'image restent ensemble.
  if(step.action==='click'&&target){
   lastHref=target.closest('a')?.getAttribute('href')||lastHref;
   stage.classList.add('tg-clicking');
   await wait(900);
  }else await wait(700);
  if(token!==generation||!playing)return;
  if(stage_<steps.length-1){stage_++;runStep(++generation);}
  else{pause();status.textContent='Tutoriel terminé. Appuie sur ▶ pour le revoir.';stage_=0;}
 }
 function pause(){
  playing=false;
  audio.pause();
  updateChrome(steps[stage_]);
 }
 function goTo(index,keepPlaying){
  audio.pause();
  audio.onended=null;
  stage_=Math.max(0,Math.min(steps.length-1,index));
  playing=keepPlaying;
  const token=++generation;
  if(keepPlaying)runStep(token);else render(token);
 }
 function startPlaying(){
  pauseOthers();
  pauseOthers=pause;
  start.hidden=true;
  playing=true;
  audio.muted=false;
  if(audio.src&&audio.currentTime>0&&!audio.ended&&!status.textContent){
   updateChrome(steps[stage_]);
   audio.play().catch(()=>{});
   return;
  }
  runStep(++generation);
 }
 play.onclick=()=>{playing?pause():startPlaying();};
 start.onclick=startPlaying;
 previous.onclick=()=>goTo(stage_-1,playing);
 next.onclick=()=>goTo(stage_+1,playing);
 full.onclick=()=>{
  const article=host.closest('article')||host;
  if(document.fullscreenElement)document.exitFullscreen();
  else article.requestFullscreen?.().catch(()=>{});
 };
 new ResizeObserver(()=>{layoutFrame();if(target){cursorToTarget();}}).observe(stage);
 const preload=new IntersectionObserver(entries=>{
  if(!entries.some(entry=>entry.isIntersecting))return;
  preload.disconnect();
  if(!generation)render(++generation);
 },{rootMargin:'200px'});
 preload.observe(host);
 updateChrome(steps[0]);
 setCaption(steps[0].say);
}

fetch('videos/narration/v2/etapes.json?v='+VERSION).then(response=>response.json()).then(data=>{
 for(const host of document.querySelectorAll('[data-tutorial]')){
  const guide=data[host.dataset.tutorial];
  if(guide)makeGuide(host,guide,host.dataset.tutorial);
 }
}).catch(error=>{
 for(const host of document.querySelectorAll('[data-tutorial]'))host.textContent='Le tutoriel n’a pas pu se charger. Recharge la page.';
 console.error(error);
});
