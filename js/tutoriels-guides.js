// Tutoriels guidés v3 : le vrai site s'affiche dans un cadre de navigateur.
// Une voix explique chaque étape (voix naturelle de l'appareil quand elle existe,
// sinon voix studio enregistrée), un projecteur éclaire l'élément, le curseur
// se déplace et clique, les pages se tournent, et une carte finale invite à essayer.

const VERSION='v3-20261130';
const DESKTOP={width:1280,height:800};
const MOBILE={width:420,height:760};
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;

function el(parent,tag,cls,text){
 const node=document.createElement(tag);
 if(cls)node.className=cls;
 if(text!==undefined)node.textContent=text;
 if(parent)parent.append(node);
 return node;
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const sentencesOf=text=>text.trim().split(/(?<=[.!?…])\s+/).filter(Boolean);

/* ---------- Voix ---------- */
// Les voix « naturelles » des appareils (Edge, Chrome, Android, iPhone) sont
// des voix neuronales très proches d'une vraie voix. On ne garde que celles-là.
let deviceVoice=null;
function scoreVoice(v){
 if(!/^fr/i.test(v.lang))return -1;
 const n=v.name;
 if(/espeak|robot|hortense|compact/i.test(n))return 0;
 let s=0;
 if(/natural|neural|online/i.test(n))s+=6;
 if(/premium|enhanced|améliorée|amelioree/i.test(n))s+=5;
 if(/denise|vivienne|eloise|amélie|amelie|audrey|aurélie|marie|julie|celeste|brigitte|coralie|jacqueline|yvette/i.test(n))s+=1;
 if(/google/i.test(n))s+=3;
 if(/android/i.test(navigator.userAgent)&&v.localService)s+=3;
 if(/fr-FR|France/i.test(v.lang+n))s+=1;
 return s;
}
function pickVoice(){
 if(!('speechSynthesis' in window))return null;
 const best=speechSynthesis.getVoices().map(v=>[scoreVoice(v),v]).filter(([s])=>s>=4).sort((a,b)=>b[0]-a[0])[0];
 deviceVoice=best?best[1]:null;
 return deviceVoice;
}
const voiceReady=new Promise(resolve=>{
 if(!('speechSynthesis' in window)){resolve(null);return;}
 if(speechSynthesis.getVoices().length){resolve(pickVoice());return;}
 speechSynthesis.addEventListener('voiceschanged',()=>resolve(pickVoice()),{once:true});
 setTimeout(()=>resolve(pickVoice()),1500);
});
function voiceMode(){
 let mode='studio';try{mode=localStorage.getItem('ell_tuto_voix')||'studio';}catch{}
 if(mode!=='appareil'||!deviceVoice)return 'studio';
 return 'appareil';
}

/* ---------- Outils de page ---------- */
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
  const form=doc.getElementById('request-form');if(form)form.hidden=false;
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
 const total=Math.round(steps.reduce((sum,step)=>sum+(step.duration||8)+1,0));
 const audio=el(host,'audio','');audio.hidden=true;audio.preload='auto';

 // Barre de navigateur : on voit toujours sur quelle page on se trouve.
 const browser=el(host,'div','tg-browser');
 const dots=el(browser,'span','tg-dots');dots.innerHTML='<i></i><i></i><i></i>';
 const address=el(browser,'span','tg-address');
 const where=el(browser,'span','tg-where');
 const progress=el(host,'div','tg-progress');const progressFill=el(progress,'i','');

 const stage=el(host,'div','tg-stage');
 const zoom=el(stage,'div','tg-zoom');
 const overlay=el(zoom,'div','tg-overlay');overlay.setAttribute('aria-hidden','true');
 const box=el(overlay,'div','tg-box');
 const pointerLayer=el(stage,'div','tg-overlay tg-pointer-layer');pointerLayer.setAttribute('aria-hidden','true');
 const callout=el(pointerLayer,'div','tg-callout');
 const calloutText=el(callout,'span','tg-callout-text');
 const cursor=el(pointerLayer,'div','tg-cursor');
 cursor.innerHTML='<svg viewBox="0 0 24 24" width="30" height="30"><path d="M4 2l15 11-6.5 1.2L16 21l-3 1.4-3.4-6.8L4 20z" fill="#fff" stroke="#3b1430" stroke-width="1.6" stroke-linejoin="round"/></svg><span class="tg-ripple"></span>';
 const burst=el(pointerLayer,'div','tg-burst');
 for(let i=0;i<8;i++){const p=el(burst,'i','',i%2?'✦':'•');p.style.setProperty('--a',(i*45)+'deg');}
 const banner=el(stage,'div','tg-banner');banner.setAttribute('aria-hidden','true');
 const bannerNum=el(banner,'b','');const bannerText=el(banner,'span','');
 const wipe=el(stage,'div','tg-wipe');wipe.setAttribute('aria-hidden','true');
 el(wipe,'span','','✦');

 // Carte d'ouverture
 const intro=el(stage,'div','tg-intro');
 el(intro,'span','tg-intro-kicker','Tutoriel · '+steps.length+' étapes · '+(total<60?total+' s':Math.round(total/60)+' min'));
 el(intro,'h4','',guide.title);
 const start=el(intro,'button','tg-start');start.type='button';
 start.innerHTML='<span aria-hidden="true">▶</span> C’est parti';
 el(intro,'small','tg-intro-hint','Avec le son 🔊 · tu peux mettre en pause à tout moment');
 el(intro,'i','tg-intro-deco tg-deco-a','✦');el(intro,'i','tg-intro-deco tg-deco-b','♡');el(intro,'i','tg-intro-deco tg-deco-c','✧');

 // Carte de fin
 const outro=el(stage,'div','tg-outro');outro.hidden=true;
 const confetti=el(outro,'div','tg-confetti');
 for(let i=0;i<26;i++){const c=el(confetti,'i','');c.style.setProperty('--x',Math.round(Math.random()*100)+'%');c.style.setProperty('--d',(Math.random()*.9).toFixed(2)+'s');c.style.setProperty('--r',Math.round(Math.random()*360)+'deg');c.style.setProperty('--c',['#e86aa0','#f5c75c','#9fd3a5','#a99be6','#7bc4e2'][i%5]);}
 el(outro,'span','tg-intro-kicker','Bravo !');
 el(outro,'h4','','Tu sais le faire. À toi de jouer !');
 const outroActions=el(outro,'div','tg-outro-actions');
 if(guide.cta){const go=el(outroActions,'a','tg-start tg-go',guide.cta.label+' ↗');go.href=guide.cta.href;}
 const again=el(outroActions,'button','tg-again','↻ Revoir');again.type='button';

 const caption=el(host,'p','tg-caption');caption.setAttribute('aria-live','polite');
 const bar=el(host,'div','tg-controls');
 const play=el(bar,'button','tg-play','▶');
 const previous=el(bar,'button','','‹');previous.setAttribute('aria-label','Étape précédente');
 const next=el(bar,'button','','›');next.setAttribute('aria-label','Étape suivante');
 const track=el(bar,'div','tg-track');
 const stepDots=steps.map((step,index)=>{
  const dot=el(track,'button','tg-step');dot.type='button';
  dot.setAttribute('aria-label','Étape '+(index+1)+' : '+step.label);
  dot.title=(index+1)+'. '+step.label;
  dot.onclick=()=>{hideCards();goTo(index,playing);};
  return dot;
 });
 const counter=el(bar,'span','tg-counter');
 const voiceButton=el(bar,'button','tg-voice','🎙');
 const full=el(bar,'button','','⛶');full.setAttribute('aria-label','Plein écran');
 for(const button of bar.querySelectorAll('button'))button.type='button';
 const status=el(host,'p','tg-status');status.setAttribute('role','status');

 let zoomLevel=1,zoomX=0,zoomY=0;
 const mapped=b=>b&&({left:zoomX+(b.left-zoomX)*zoomLevel,top:zoomY+(b.top-zoomY)*zoomLevel,width:b.width*zoomLevel,height:b.height*zoomLevel});
 let current=0,generation=0,playing=false,iframe=null,iframePath='',target=null,lastHref='',frame=DESKTOP,words=[],sentenceSpans=[];
 const frameSize=()=>stage.clientWidth&&stage.clientWidth<600?MOBILE:DESKTOP;

 function updateVoiceButton(){
  const mode=voiceMode();
  voiceButton.hidden=!deviceVoice;
  voiceButton.textContent=mode==='appareil'?'🎙 Naturelle':'🎙 Studio';
  voiceButton.setAttribute('aria-label','Voix : '+(mode==='appareil'?'naturelle de ton appareil':'studio')+'. Changer de voix');
 }
 voiceReady.then(updateVoiceButton);
 voiceButton.onclick=()=>{
  const nextMode=voiceMode()==='appareil'?'studio':'appareil';
  try{localStorage.setItem('ell_tuto_voix',nextMode);}catch{}
  updateVoiceButton();
  if(playing)goTo(current,true);
 };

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
 function cursorTo(x,y){cursor.style.left=x+'px';cursor.style.top=y+'px';burst.style.left=x+'px';burst.style.top=y+'px';}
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
  if(!b){setZoom(1,0,0);return;}
  const ratio=Math.max(b.width/stage.clientWidth,b.height/stage.clientHeight);
  const mobile=frame===MOBILE;
  const z=ratio<.12?(mobile?1.3:1.55):ratio<.3?(mobile?1.15:1.3):ratio<.55?1.12:1;
  setZoom(z,b.left+b.width/2,b.top+b.height/2);
 }

 // Sous-titres : chaque phrase s'allume au moment où elle est dite.
 function setCaption(text){
  caption.replaceChildren();
  sentenceSpans=sentencesOf(text).map((sentence,index)=>{
   const span=el(caption,'span','tg-sentence');
   if(index)span.before(' ');
   span._words=sentence.split(/(\s+)/).map(part=>el(span,'span',/\s+/.test(part)?'':'tg-word',part)).filter(w=>w.className);
   return span;
  });
  words=sentenceSpans.flatMap(span=>span._words);
 }
 function highlight(sentenceIndex,fraction){
  sentenceSpans.forEach((span,index)=>{
   span.classList.toggle('tg-now',index===sentenceIndex);
   const count=index<sentenceIndex?span._words.length:index>sentenceIndex?0:Math.round(fraction*span._words.length);
   span._words.forEach((word,w)=>word.classList.toggle('tg-said',w<count));
  });
 }
 function studioKaraoke(){
  const step=steps[current];
  if(!audio.duration||!step)return;
  const marks=step.marks||[0];
  const t=audio.currentTime;
  let index=0;while(index<marks.length-1&&t>=marks[index+1])index++;
  const end=index<marks.length-1?marks[index+1]-.35:audio.duration-.35;
  highlight(index,Math.min(1,Math.max(0,(t-marks[index])/Math.max(.4,end-marks[index]))));
  progressFill.style.width=((current+Math.min(1,t/audio.duration))/steps.length*100)+'%';
 }
 audio.addEventListener('timeupdate',studioKaraoke);

 function updateChrome(step){
  address.textContent='entre-les-lignes › '+step.page;
  where.textContent='Tu es ici : '+step.page;
  counter.textContent=(current+1)+' / '+steps.length;
  stepDots.forEach((dot,index)=>{dot.classList.toggle('tg-done',index<current);dot.classList.toggle('tg-current',index===current);});
  previous.disabled=current===0;
  next.disabled=current===steps.length-1;
  play.textContent=playing?'Ⅱ':'▶';
  play.setAttribute('aria-label',playing?'Mettre en pause':'Lire le tutoriel');
  if(!playing)progressFill.style.width=(current/steps.length*100)+'%';
 }
 function resolvePath(step){
  if(step.path!=='@previous')return step.path;
  try{
   const url=new URL(lastHref,location.href);
   if(url.origin===location.origin)return url.pathname.split('/').pop()+url.search;
  }catch{}
  return 'livre.html?id=notices-marivaux-jeu-amour-hasard';
 }
 async function loadPage(path,demo){
  if(iframe&&iframePath===path+(demo?'#demo':''))return iframe.contentDocument;
  const turning=!!iframe&&!reduced;
  if(turning){stage.classList.add('tg-turning');await wait(420);}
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
  const doc=await loaded;
  if(turning)setTimeout(()=>stage.classList.remove('tg-turning'),250);
  return doc;
 }
 async function typeInto(input,text,token){
  if(!input||!('value' in input))return;
  input.value='';
  for(const char of text){
   if(token!==generation)return;
   input.value+=char;
   input.dispatchEvent(new Event('input',{bubbles:true}));
   await wait(85);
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
 function showBanner(){
  banner.classList.remove('tg-show');void banner.offsetWidth;
  bannerNum.textContent=current+1;
  bannerText.textContent=steps[current].label;
  banner.classList.add('tg-show');
 }

 async function render(token){
  const step=steps[current];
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
  if(playing)showBanner();
  place();
  box.classList.remove('tg-in');void box.offsetWidth;box.classList.add('tg-in');
  overlay.classList.remove('tg-hidden');
  pointerLayer.classList.remove('tg-hidden');
  await wait(350);
  cursorToTarget();
  setTimeout(()=>{if(token===generation)zoomOnTarget();},1000);
  return true;
 }

 function speakDevice(text,token){
  return new Promise(resolve=>{
   const parts=sentencesOf(text);
   let index=0,timer=0;
   const estimate=part=>Math.max(1.2,part.length/14);
   const speakNext=()=>{
    if(token!==generation||!playing){resolve();return;}
    if(index>=parts.length){highlight(parts.length,1);resolve();return;}
    const u=new SpeechSynthesisUtterance(parts[index]);
    u.voice=deviceVoice;u.lang=deviceVoice.lang;u.rate=1;u.pitch=1.04;
    const begin=performance.now(),dur=estimate(parts[index]),me=index;
    clearInterval(timer);
    timer=setInterval(()=>{
     const f=Math.min(1,(performance.now()-begin)/1000/dur);
     highlight(me,f);
     progressFill.style.width=((current+(me+f)/parts.length)/steps.length*100)+'%';
    },120);
    u.onboundary=e=>{if(e.name==='word'){const f=e.charIndex/parts[me].length;highlight(me,f);}};
    u.onend=()=>{clearInterval(timer);index++;setTimeout(speakNext,me<parts.length-1?260:0);};
    u.onerror=()=>{clearInterval(timer);resolve('error');};
    speechSynthesis.speak(u);
   };
   speechSynthesis.cancel();
   speakNext();
  });
 }
 async function speakStudio(token){
  audio.src='videos/narration/v2/'+name+'-'+(current+1)+'.mp3?v='+VERSION;
  try{await audio.play();}
  catch{
   if(token!==generation)return 'blocked';
   pause();
   status.textContent='Appuie sur ▶ pour lancer la voix.';
   return 'blocked';
  }
  await new Promise(resolve=>{audio.onended=resolve;});
  return 'ok';
 }

 async function runStep(token){
  const ok=await render(token);
  if(!ok||token!==generation)return;
  const step=steps[current];
  if(!playing)return;
  const typing=step.action==='type'?wait(1300).then(()=>typeInto(target,step.text||'',token)):null;
  let result;
  if(voiceMode()==='appareil'){
   await wait(250);
   result=await speakDevice(step.say,token);
   if(result==='error'&&token===generation&&playing)result=await speakStudio(token);
  }else result=await speakStudio(token);
  if(result==='blocked')return;
  if(typing)await typing;
  if(token!==generation||!playing)return;
  // Le geste arrive à la fin de la phrase : la voix et l'image restent ensemble.
  if(step.action==='click'&&target){
   lastHref=target.closest('a')?.getAttribute('href')||lastHref;
   stage.classList.add('tg-clicking');
   await wait(950);
  }else await wait(650);
  if(token!==generation||!playing)return;
  if(current<steps.length-1){current++;runStep(++generation);}
  else finish();
 }
 function finish(){
  playing=false;
  progressFill.style.width='100%';
  updateChrome(steps[current]);
  play.textContent='▶';
  outro.hidden=false;
  outro.classList.remove('tg-show');void outro.offsetWidth;outro.classList.add('tg-show');
 }
 function hideCards(){intro.hidden=true;outro.hidden=true;}
 function pause(){
  playing=false;
  audio.pause();
  if('speechSynthesis' in window)speechSynthesis.cancel();
  updateChrome(steps[current]);
 }
 function goTo(index,keepPlaying){
  audio.pause();
  audio.onended=null;
  if('speechSynthesis' in window)speechSynthesis.cancel();
  current=Math.max(0,Math.min(steps.length-1,index));
  playing=keepPlaying;
  const token=++generation;
  if(keepPlaying)runStep(token);else render(token);
 }
 async function startPlaying(){
  pauseOthers();
  pauseOthers=pause;
  hideCards();
  await voiceReady;updateVoiceButton();
  playing=true;
  audio.muted=false;
  if(voiceMode()==='studio'&&audio.src&&audio.currentTime>0&&!audio.ended&&!status.textContent){
   updateChrome(steps[current]);
   audio.play().catch(()=>{});
   return;
  }
  runStep(++generation);
 }
 play.onclick=()=>{playing?pause():startPlaying();};
 start.onclick=startPlaying;
 again.onclick=()=>{current=0;outro.hidden=true;startPlaying();};
 previous.onclick=()=>{hideCards();goTo(current-1,playing);};
 next.onclick=()=>{hideCards();goTo(current+1,playing);};
 full.onclick=()=>{
  const article=host.closest('article')||host;
  if(document.fullscreenElement)document.exitFullscreen();
  else article.requestFullscreen?.().catch(()=>{});
 };
 new ResizeObserver(()=>{layoutFrame();if(target)cursorToTarget();}).observe(stage);
 const preload=new IntersectionObserver(entries=>{
  if(!entries.some(entry=>entry.isIntersecting))return;
  preload.disconnect();
  if(!generation)render(++generation);
 },{rootMargin:'200px'});
 preload.observe(host);
 updateChrome(steps[0]);
 setCaption(steps[0].say);
}

// Dans l'aperçu (iframe) d'un autre tutoriel, on ne relance pas de tutoriel.
if(window.self===window.top){
 fetch('videos/narration/v2/etapes.json?v='+VERSION).then(response=>response.json()).then(data=>{
  for(const host of document.querySelectorAll('[data-tutorial]')){
   const guide=data[host.dataset.tutorial];
   if(guide)makeGuide(host,guide,host.dataset.tutorial);
  }
 }).catch(error=>{
  for(const host of document.querySelectorAll('[data-tutorial]'))host.textContent='Le tutoriel n’a pas pu se charger. Recharge la page.';
  console.error(error);
 });
}
