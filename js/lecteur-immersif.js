// Mode lecture immersif : le PDF occupe tout l'écran, une petite barre d'outils
// flottante s'agrandit seulement quand on surligne. Tous les boutons pilotent
// les commandes d'origine du lecteur : aucune fonction n'est remplacée.
(()=>{
 const $=id=>document.getElementById(id);
 const mobile=()=>matchMedia('(max-width: 820px)').matches;
 let ui=null,observer=null,lastScroll=0;

 function el(tag,cls,text,parent){
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text!==undefined)node.textContent=text;
  if(parent)parent.append(node);
  return node;
 }
 function button(cls,label,icon,parent,onclick,short){
  const b=el('button','ux-rb '+cls,'',parent);
  b.type='button';b.setAttribute('aria-label',label);b.title=label;
  b.innerHTML='<span aria-hidden="true">'+icon+'</span><small aria-hidden="true">'+(short||label)+'</small>';
  b.onclick=onclick;
  return b;
 }
 const press=id=>$(id)?.click();
 const reader=()=>document.querySelector('.annotated-reader');
 const isOpen=()=>reader()?.classList.contains('reader-expanded');

 function setZoom(step){
  const select=$('pdf-zoom');if(!select)return;
  const index=Math.max(0,Math.min(select.options.length-1,select.selectedIndex+step));
  if(index===select.selectedIndex)return;
  select.selectedIndex=index;
  select.dispatchEvent(new Event('change'));
  sync();
 }

 function build(){
  const section=reader();
  if(!section||section.querySelector('.ux-rbar'))return;
  ui={};
  // Barre du haut : quitter, titre, page, zoom
  const top=ui.top=el('div','ux-rtop','',section);
  button('ux-close','Quitter la lecture','✕',top,()=>toggle(false));
  ui.title=el('span','ux-rtitle',(document.querySelector('.reader-entree h1, h1')?.textContent||'Lecture').trim(),top);
  ui.page=button('ux-pagebtn','Aller à la page','1 / 1',top,()=>{
   const total=Number(($('pdf-total')?.textContent||'').replace(/\D/g,''))||1;
   const value=prompt('Aller à la page (1 à '+total+') :',$('pdf-page')?.value||'1');
   if(!value)return;
   const input=$('pdf-page');input.value=value;
   input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  });
  button('ux-zoomout','Réduire','−',top,()=>setZoom(-1));
  button('ux-zoomin','Agrandir','+',top,()=>setZoom(1));

  // Barre d'outils flottante
  const bar=ui.bar=el('div','ux-rbar','',section);
  bar.setAttribute('role','toolbar');bar.setAttribute('aria-label','Outils de lecture');
  const extra=ui.extra=el('div','ux-rextra','',bar);
  ui.help=el('p','ux-rhelp','',extra);
  ui.colors=el('div','ux-rcolors','',extra);
  ui.colors.setAttribute('role','group');ui.colors.setAttribute('aria-label','Couleur');
  ui.highlight=el('button','ux-rhighlight','✎ Surligner la sélection',extra);
  ui.highlight.type='button';ui.highlight.onclick=()=>press('save-selection');
  const row=el('div','ux-rrow','',bar);
  button('ux-prev','Page précédente','‹',row,()=>press('pdf-prev'),'Préc.');
  ui.text=button('ux-tool','Surligner du texte','✎',row,()=>tool('text-mode'),'Texte');
  ui.area=button('ux-tool','Surligner une zone','▭',row,()=>tool('area-mode'),'Zone');
  ui.erase=button('ux-tool','Gommer un surlignage','⌫',row,()=>tool('erase-mode'),'Gomme');
  ui.undo=button('','Annuler le dernier surlignage','↶',row,()=>press('undo-mark'),'Annuler');
  ui.notes=button('ux-notes','Mes notes et ma fiche','🗒',row,()=>sheet(!section.classList.contains('ux-sheet-open')),'Notes');
  button('ux-next','Page suivante','›',row,()=>press('pdf-next'),'Suiv.');
  ui.toast=el('p','ux-rtoast','',section);ui.toast.setAttribute('role','status');

  // Volet des notes (fiche + passage choisi), affiché par-dessus le PDF
  const head=ui.sheetHead=el('div','ux-sheethead','');
  el('strong','','Mes notes sur ce livre',head);
  const tabs=el('div','ux-sheettabs','',head);
  const goto=(selector,label)=>{const b=el('button','',label,tabs);b.type='button';b.onclick=()=>section.querySelector(selector)?.scrollIntoView({behavior:'smooth',block:'start'});};
  goto('.reader-comment','Mon passage');goto('#reader-sheet','Ma fiche');goto('#reader-legends','Couleurs');
  const close=el('button','ux-sheetclose','Fermer',head);close.type='button';close.onclick=()=>sheet(false);
  section.querySelector('.reader-bottom')?.prepend(head);

  // Glisser à gauche / à droite pour tourner les pages
  const scroller=$('pdf-scroll');
  let start=null;
  scroller.addEventListener('touchstart',event=>{
   if(!isOpen()||event.touches.length!==1)return;
   start={x:event.touches[0].clientX,y:event.touches[0].clientY,t:Date.now()};
  },{passive:true});
  scroller.addEventListener('touchend',event=>{
   if(!start||!isOpen())return;
   const t=event.changedTouches[0],dx=t.clientX-start.x,dy=t.clientY-start.y,fast=Date.now()-start.t<600;
   const zoomed=Number($('pdf-zoom')?.value||1)>1;
   const selecting=String(getSelection()).trim().length>0;
   start=null;
   if(fast&&!zoomed&&!selecting&&Math.abs(dx)>70&&Math.abs(dx)>Math.abs(dy)*1.8&&!$('area-mode')?.matches('[aria-pressed="true"]')){
    press(dx<0?'pdf-next':'pdf-prev');
   }
  },{passive:true});
  // Les barres se cachent quand on lit vers le bas, reviennent quand on remonte
  scroller.addEventListener('scroll',()=>{
   if(!isOpen())return;
   const y=scroller.scrollTop;
   if(!section.classList.contains('ux-tools-open'))section.classList.toggle('ux-bars-hidden',y>lastScroll+12&&y>80);
   if(y<lastScroll-12)section.classList.remove('ux-bars-hidden');
   lastScroll=y;
  },{passive:true});
  scroller.addEventListener('click',()=>{if(isOpen()&&!String(getSelection()).trim())section.classList.remove('ux-bars-hidden');});

  let queued=0;
  observer=new MutationObserver(()=>{cancelAnimationFrame(queued);queued=requestAnimationFrame(sync);});
  const watch={subtree:true,attributes:true,attributeFilter:['aria-pressed','disabled','value'],childList:true,characterData:true};
  for(const node of [section.querySelector('.reader-tools'),$('reader-help-extra')])if(node)observer.observe(node,watch);
  $('pdf-page')?.addEventListener('change',sync);
  sync();
 }

 function tool(id){
  const section=reader();
  const target=$(id);
  const already=target?.getAttribute('aria-pressed')==='true'&&section.classList.contains('ux-tools-open');
  if(already){section.classList.remove('ux-tools-open');sync();return;}
  if(target&&target.getAttribute('aria-pressed')!=='true')target.click();
  section.classList.add('ux-tools-open');
  section.classList.remove('ux-bars-hidden');
  sync();
 }

 function sheet(open){
  const section=reader();
  section.classList.toggle('ux-sheet-open',open);
  ui.notes.setAttribute('aria-pressed',String(open));
  if(open)section.querySelector('.reader-bottom')?.scrollTo({top:0});
 }

 const setText=(node,text)=>{if(node&&node.textContent!==text)node.textContent=text;};
 const setAttr=(node,name,value)=>{if(node&&node.getAttribute(name)!==value)node.setAttribute(name,value);};
 function sync(){
  if(!ui)return;
  const section=reader();
  setText(ui.page.querySelector('span'),($('pdf-page')?.value||'1')+' / '+(($('pdf-total')?.textContent||'').replace(/[^\d]/g,'')||'?'));
  const pairs=[[ui.text,'text-mode'],[ui.area,'area-mode'],[ui.erase,'erase-mode']];
  for(const [mine,id] of pairs){
   const original=$(id);
   mine.disabled=!original||original.disabled;
   setAttr(mine,'aria-pressed',String(section.classList.contains('ux-tools-open')&&original?.getAttribute('aria-pressed')==='true'));
  }
  ui.undo.disabled=!$('undo-mark')||$('undo-mark').disabled;
  section.querySelector('.ux-prev').disabled=$('pdf-prev')?.disabled;
  section.querySelector('.ux-next').disabled=$('pdf-next')?.disabled;
  const draft=$('save-selection')&&!$('save-selection').disabled;
  ui.highlight.hidden=!draft;
  section.classList.toggle('ux-has-draft',draft);
  const help=$('reader-help-extra')?.textContent||'';
  if(ui.help.textContent!==help)ui.help.textContent=help;
  // Couleurs : copies des crayons d'origine
  const pencils=[...section.querySelectorAll('.reader-pencils .pencil')];
  if(ui.colors.childElementCount!==pencils.length){
   ui.colors.replaceChildren(...pencils.map(pencil=>{
    const dot=document.createElement('button');
    dot.type='button';dot.className='ux-dot';
    dot.style.setProperty('--dot',pencil.dataset.pencil);
    dot.title=pencil.title;dot.setAttribute('aria-label',pencil.title);
    dot.onclick=()=>{pencil.click();sync();};
    return dot;
   }));
  }
  pencils.forEach((pencil,index)=>setAttr(ui.colors.children[index],'aria-pressed',pencil.getAttribute('aria-pressed')||'false'));
  const label=$('pencil-label')?.textContent||'';
  if(ui.colors.dataset.label!==label)ui.colors.dataset.label=label;
  // Messages d'enregistrement : petite bulle temporaire
  const status=$('reader-save-status')?.textContent.trim()||'';
  if(status&&status!==ui.lastStatus){
   ui.lastStatus=status;ui.toast.textContent=status;ui.toast.classList.add('is-on');
   clearTimeout(ui.toastTimer);ui.toastTimer=setTimeout(()=>ui.toast.classList.remove('is-on'),3200);
  }
 }

 function toggle(open){
  const section=reader(),expand=$('reader-expand');
  if(!section||!expand)return;
  if(open===isOpen())return;
  build();
  expand.click();
  document.body.classList.toggle('ux-immersive',open);
  section.classList.remove('ux-sheet-open','ux-tools-open','ux-bars-hidden');
  if(open){
   history.pushState({uxReading:true},'');
   section.querySelector('.ux-close')?.focus({preventScroll:true});
  }else if(history.state?.uxReading)history.back();
  sync();
 }
 addEventListener('popstate',()=>{if(isOpen()&&document.body.classList.contains('ux-immersive')){const expand=$('reader-expand');expand?.click();document.body.classList.remove('ux-immersive');}});
 addEventListener('keydown',event=>{
  if(!isOpen()||!document.body.classList.contains('ux-immersive'))return;
  if(['INPUT','TEXTAREA','SELECT'].includes(event.target.tagName))return;
  if(event.key==='Escape'){event.preventDefault();toggle(false);}
  if(event.key==='ArrowRight')press('pdf-next');
  if(event.key==='ArrowLeft')press('pdf-prev');
 });


 // Offres d'abonnement du lecteur regroupées dans un seul encadré discret
 function groupOffers(){
  const section=reader();if(!section)return;
  const previews=[...section.querySelectorAll('.premium-preview')].filter(node=>!node.closest('.ux-cercle')&&!node.hidden);
  if(!previews.length)return;
  let box=section.querySelector('.ux-cercle');
  if(!box){
   box=document.createElement('details');box.className='ux-cercle';
   box.innerHTML='<summary>✦ Plus d’outils avec le Cercle <span class="ux-cercle-count"></span></summary><ul></ul><a class="btn secondary" href="le-cercle.html#comparatif">Comparer les formules ↗</a>';
   (section.querySelector('.reader-exports')||section.querySelector('.reader-tools'))?.after(box);
  }
  const list=box.querySelector('ul');
  for(const preview of previews){
   const summary=preview.querySelector('summary');
   const lock=summary?.querySelector('.plan-lock, [class*="lock"]');
   const item=document.createElement('li');
   item.textContent=(summary?.childNodes[0]?.textContent||summary?.textContent||'').trim();
   if(lock){const tag=document.createElement('span');tag.className='ux-cercle-plan';tag.textContent=lock.textContent.replace(/🔒|Abonnement\s*/g,'').trim();item.append(' ',tag);}
   list.append(item);
   preview.hidden=true;
  }
  box.querySelector('.ux-cercle-count').textContent='('+list.children.length+')';
  section.querySelector('.reader-exports')?.classList.toggle('ux-empty-exports',![...section.querySelectorAll('.reader-exports > :not([hidden])')].length);
 }

 // Le bouton « Plein écran » ouvre désormais le mode immersif
 function wire(){
  const expand=$('reader-expand');
  if(!expand||expand.dataset.uxWired)return false;
  expand.dataset.uxWired='1';
  expand.textContent='⛶ Lire en plein écran';
  expand.addEventListener('click',event=>{
   if(event.isTrusted){event.stopImmediatePropagation();toggle(!isOpen());}
  },true);
  // Grand bouton sur l'aperçu du PDF (téléphone)
  const scroller=$('pdf-scroll');
  if(scroller&&!document.querySelector('.ux-readnow')){
   const go=el('button','ux-readnow','📖 Lire en plein écran');
   go.type='button';go.onclick=()=>toggle(true);
   scroller.before(go);
  }
  // « Ouvrir le lecteur » sur téléphone : plein écran direct
  document.querySelectorAll('a[href="#reader-content"]').forEach(link=>link.addEventListener('click',event=>{
   if(!mobile()||!$('reader-expand'))return;
   event.preventDefault();toggle(true);
  }));
  if(mobile()&&location.hash==='#reader-content')setTimeout(()=>toggle(true),400);
  groupOffers();
  new MutationObserver(()=>groupOffers()).observe(reader(),{childList:true,subtree:true});
  return true;
 }
 const wait=new MutationObserver(()=>{if(wire())wait.disconnect();});
 const start=()=>{if(!wire())wait.observe(document.body,{childList:true,subtree:true});};
 document.readyState==='loading'?document.addEventListener('DOMContentLoaded',start):start();
})();
