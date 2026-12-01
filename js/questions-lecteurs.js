// FAQ des lecteurs : une page par livre (faq-livre.html?id=…), un aperçu sur la fiche,
// et une page d'accueil (questions.html). Les questions les plus demandées remontent.
// Données dans Firestore (collection book_questions), protégées par firebase/firestore.rules.
import {getApps} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {getFirestore,collection,query,where,orderBy,limit,getDocs,getDoc,addDoc,doc,deleteDoc,runTransaction,serverTimestamp,getCountFromServer} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import {auth,onAccount,isQuentinAccount} from './request-service.js';

export const THEMES={
 comprendre:'Comprendre l’histoire',
 personnages:'Personnages',
 idees:'Idées et thèmes',
 fin:'Fin et interprétation',
 style:'Style et écriture',
 pratique:'Mettre en pratique',
 contexte:'Auteur et contexte',
 conseils:'Conseils de lecture'
};
const db=getFirestore(getApps()[0]);
const dateFormat=new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'short',year:'numeric'});
let account=null;
onAccount(user=>{account=user;for(const fn of listeners)fn();});
const listeners=new Set();

function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
const who=()=>account?.displayName?.trim()||'Membre Bouquinote';
const isModerator=()=>!!account&&isQuentinAccount(account)&&account.emailVerified;
const loginHref=()=>'connexion-firebase.html?retour='+encodeURIComponent(location.pathname.split('/').pop()+location.search);
const faqHref=(id,hash='')=>'faq-livre.html?id='+encodeURIComponent(id)+hash;
const when=t=>t?.toDate?dateFormat.format(t.toDate()):'à l’instant';
function friendly(error){
 const code=String(error?.code||'');
 if(code.includes('permission-denied'))return 'Les questions des lecteurs ouvrent très bientôt. Reviens dans quelques jours ♡';
 if(code.includes('unavailable'))return 'Connexion impossible pour le moment. Vérifie ta connexion et réessaie.';
 return 'Une erreur est survenue. Réessaie dans un instant.';
}

async function toggleLike(path){
 if(!account)throw Object.assign(Error('login'),{code:'login'});
 const target=doc(db,...path);
 const like=doc(db,...path,'likes',account.uid);
 return runTransaction(db,async tx=>{
  const [t,l]=await Promise.all([tx.get(target),tx.get(like)]);
  const count=Number(t.data()?.likeCount||0);
  if(l.exists()){tx.delete(like);tx.update(target,{likeCount:count-1});return false;}
  tx.set(like,{createdAt:serverTimestamp()});tx.update(target,{likeCount:count+1});return true;
 });
}
async function likedBy(path){
 if(!account)return false;
 try{return (await getDoc(doc(db,...path,'likes',account.uid))).exists();}catch{return false;}
}

function likeButton(path,count,onDone,kind='question'){
 const b=el('button','bq-like');b.type='button';
 let liked=false,n=count;
 const word=kind==='question'?'J’ai la même question':'Utile';
 const draw=()=>{b.replaceChildren(el('span','bq-like-ico',liked?'♥':'♡'),document.createTextNode(' '+word+' '),el('span','bq-like-n',String(n)));b.setAttribute('aria-pressed',String(liked));b.classList.toggle('is-on',liked);};
 likedBy(path).then(v=>{liked=v;draw();});
 b.onclick=async()=>{
  if(!account){location.href=loginHref();return;}
  b.disabled=true;
  try{liked=await toggleLike(path);n+=liked?1:-1;draw();b.classList.remove('pop');void b.offsetWidth;b.classList.add('pop');onDone?.();}
  catch(e){b.title=friendly(e);}
  finally{b.disabled=false;}
 };
 draw();return b;
}

function authorLine(data){
 const p=el('p','bq-q-meta');
 p.append(el('strong','',data.authorName||'Membre Bouquinote'),document.createTextNode(' · '+when(data.createdAt)));
 return p;
}

async function renderAnswers(qid,box,status){
 box.replaceChildren(el('p','bq-q-muted','Chargement des réponses…'));
 let snap;
 try{snap=await getDocs(collection(db,'book_questions',qid,'answers'));}
 catch(e){box.replaceChildren(el('p','bq-q-muted',friendly(e)));return;}
 const answers=snap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.likeCount||0)-(a.likeCount||0)||(a.createdAt?.seconds||0)-(b.createdAt?.seconds||0));
 box.replaceChildren();
 if(!answers.length)box.append(el('p','bq-q-muted','Pas encore de réponse. Lance-toi !'));
 answers.forEach((a,i)=>{
  const item=el('article','bq-answer'+(i===0&&(a.likeCount||0)>0?' is-best':''));
  if(i===0&&(a.likeCount||0)>0)item.append(el('span','bq-best','✦ Réponse jugée la plus utile'));
  item.append(authorLine(a),el('p','bq-answer-text',a.text));
  const row=el('div','bq-q-actions');
  row.append(likeButton(['book_questions',qid,'answers',a.id],a.likeCount||0,null,'answer'));
  if(account&&(a.authorUid===account.uid||isModerator())){
   const del=el('button','bq-link','Supprimer');del.type='button';
   del.onclick=async()=>{try{await deleteDoc(doc(db,'book_questions',qid,'answers',a.id));renderAnswers(qid,box,status);status?.();}catch(e){del.textContent=friendly(e);}};
   row.append(del);
  }
  item.append(row);box.append(item);
 });
 // formulaire de réponse
 if(account){
  const form=el('form','bq-answer-form');
  const label=el('label','', 'Ta réponse');
  const ta=el('textarea');ta.required=true;ta.maxLength=1500;ta.rows=2;ta.placeholder='Partage ton avis, un passage, une piste…';
  label.append(ta);
  const send=el('button','btn','Répondre');
  const msg=el('p','bq-q-muted');msg.setAttribute('role','status');
  form.append(label,send,msg);
  form.onsubmit=async e=>{
   e.preventDefault();const text=ta.value.trim();if(text.length<2)return;
   send.disabled=true;
   try{await addDoc(collection(db,'book_questions',qid,'answers'),{text,authorUid:account.uid,authorName:who(),likeCount:0,createdAt:serverTimestamp()});ta.value='';await renderAnswers(qid,box,status);status?.();}
   catch(err){msg.textContent=friendly(err);}
   finally{send.disabled=false;}
  };
  box.append(form);
 }else{
  const a=el('a','bq-link','Connecte-toi pour répondre');a.href=loginHref();box.append(a);
 }
}


const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
const words=s=>new Set(norm(s).split(/[^a-z0-9]+/).filter(w=>w.length>3));
function similar(text,items){
 const w=words(text);if(w.size<2)return [];
 return items.map(q=>{const o=words(q.text);let n=0;for(const x of w)if(o.has(x))n++;return {q,score:n/Math.max(3,Math.min(w.size,o.size))};})
  .filter(x=>x.score>=.5).sort((a,b)=>b.score-a.score).slice(0,3).map(x=>x.q);
}
async function answerCount(id){try{return (await getCountFromServer(collection(db,'book_questions',id,'answers'))).data().count;}catch{return 0;}}
async function bestAnswer(id){try{const s=await getDocs(query(collection(db,'book_questions',id,'answers'),orderBy('likeCount','desc'),limit(1)));return s.docs[0]?{id:s.docs[0].id,...s.docs[0].data()}:null;}catch{return null;}}

function questionCard(q,{showBook,onChange}={}){
 const card=el('article','bq-question');card.id='q-'+q.id;
 const head=el('div','bq-q-head');
 head.append(el('span','bq-theme',THEMES[q.theme]||'Question'));
 if(showBook&&q.bookTitle){const a=el('a','bq-q-book',q.bookTitle);a.href=faqHref(q.bookId);head.append(a);}
 card.append(head);
 const text=el('h3','bq-q-text',q.text);
 if(q.spoiler){
  card.classList.add('has-spoiler');
  const reveal=el('button','bq-spoiler','⚠ Révèle un passage clé · Afficher');reveal.type='button';
  reveal.onclick=()=>{card.classList.remove('has-spoiler');reveal.remove();};
  card.append(reveal);
 }
 card.append(text,authorLine(q));
 const actions=el('div','bq-q-actions');
 actions.append(likeButton(['book_questions',q.id],q.likeCount||0,onChange,'question'));
 const toggle=el('button','bq-answers-toggle','Réponses');toggle.type='button';toggle.setAttribute('aria-expanded','false');
 const box=el('div','bq-answers');box.hidden=true;
 const label=n=>{q.answers=n;toggle.textContent=n>1?'Voir les '+n+' réponses':n===1?'Voir la réponse':'Répondre';};
 const count=()=>answerCount(q.id).then(label);
 if(typeof q.answers==='number')label(q.answers);else count();
 card.open=()=>{box.hidden=false;toggle.setAttribute('aria-expanded','true');renderAnswers(q.id,box,count);};
 toggle.onclick=()=>{if(box.hidden)card.open();else{box.hidden=true;toggle.setAttribute('aria-expanded','false');}};
 actions.append(toggle);
 if(account&&(q.authorUid===account.uid||isModerator())){
  const del=el('button','bq-link','Supprimer');del.type='button';
  del.onclick=async()=>{if(!confirmInline(del))return;try{await deleteDoc(doc(db,'book_questions',q.id));card.remove();onChange?.();}catch(e){del.textContent=friendly(e);}};
  actions.append(del);
 }
 card.append(actions,box);
 return card;
}
function confirmInline(btn){if(btn.dataset.sure)return true;btn.dataset.sure='1';btn.textContent='Confirmer la suppression';setTimeout(()=>{delete btn.dataset.sure;btn.textContent='Supprimer';},4000);return false;}

// Pistes de discussion : pour que la FAQ ne soit jamais vide (cours, club de lecture)
const PRATIQUE=new Set(['savoirs','vie-et-societe','creativite','spiritualites']);
function prompts(book){
 if(PRATIQUE.has(book.genre))return [
  ['pratique','Quel conseil du livre as-tu appliqué en premier, et qu’est-ce que ça a changé ?'],
  ['idees','Quelle idée du livre t’a fait changer d’avis ?'],
  ['pratique','Qu’est-ce qui a vraiment marché pour toi, et qu’est-ce qui n’a pas marché ?'],
  ['conseils','À qui recommanderais-tu ce livre, et à quel moment de sa vie ?']];
 return [
  ['personnages','Quel personnage t’a le plus marqué·e, et pourquoi ?'],
  ['idees','Selon toi, quel est le message principal du livre ?'],
  ['fin','La fin t’a-t-elle surpris·e ? Comment l’interprètes-tu ?'],
  ['style','Quel passage ou quelle phrase t’a le plus touché·e ?']];
}

function askForm(book,getItems,onDone){
 const form=el('form','bq-ask');form.id='poser';
 form.append(el('h2','bq-ask-title','4 · Pose ta question'),el('p','bq-q-muted','À propos de « '+book.title+' ». Une question claire = de meilleures réponses.'));
 const themeLabel=el('label','', 'Thème');
 const sel=el('select');sel.required=true;
 sel.append(new Option('Choisis un thème',''));
 for(const [k,v] of Object.entries(THEMES))sel.append(new Option(v,k));
 themeLabel.append(sel);
 const qLabel=el('label','', 'Ta question');
 const ta=el('textarea');ta.required=true;ta.minLength=8;ta.maxLength=400;ta.rows=3;ta.placeholder='Ex. : Pourquoi le personnage principal finit-il par avouer ?';
 qLabel.append(ta);
 const dup=el('div','bq-dup');dup.hidden=true;dup.setAttribute('aria-live','polite');
 ta.oninput=()=>{
  const m=similar(ta.value,getItems());dup.replaceChildren();dup.hidden=!m.length;if(!m.length)return;
  dup.append(el('p','bq-dup-title','Ta question existe peut-être déjà :'));
  for(const q of m){const row=el('div','bq-dup-row');const a=el('a','',q.text);a.href='#q-'+q.id;a.onclick=e=>{e.preventDefault();const c=document.getElementById('q-'+q.id);c?.scrollIntoView({behavior:'smooth',block:'center'});c?.open?.();};row.append(a,likeButton(['book_questions',q.id],q.likeCount||0,null,'question'));dup.append(row);}
 };
 const sp=el('label','bq-check');const cb=el('input');cb.type='checkbox';sp.append(cb,document.createTextNode(' Ma question révèle la fin ou un rebondissement'));
 const send=el('button','btn','Publier ma question');
 const msg=el('p','bq-q-muted');msg.setAttribute('role','status');
 form.append(themeLabel,qLabel,dup,sp,send,msg);
 form.onsubmit=async e=>{
  e.preventDefault();
  if(!account){location.href=loginHref();return;}
  const text=ta.value.trim();if(text.length<8){msg.textContent='Ta question est un peu courte.';return;}
  send.disabled=true;msg.textContent='';
  try{
   await addDoc(collection(db,'book_questions'),{bookId:book.id,bookTitle:book.title.slice(0,200),theme:sel.value,text,spoiler:cb.checked,authorUid:account.uid,authorName:who(),likeCount:0,createdAt:serverTimestamp()});
   ta.value='';cb.checked=false;sel.value='';dup.hidden=true;msg.textContent='Merci ! Ta question est publiée ♡';onDone?.();
  }catch(err){msg.textContent=friendly(err);}
  finally{send.disabled=false;}
 };
 form.prefill=(theme,text)=>{sel.value=theme;ta.value=text;ta.dispatchEvent(new Event('input'));form.scrollIntoView({behavior:'smooth',block:'center'});setTimeout(()=>ta.focus({preventScroll:true}),400);};
 return form;
}

function chips(onChange){
 const box=el('div','bq-chips');box.setAttribute('role','group');box.setAttribute('aria-label','Filtrer par thème');
 let theme='';
 const mk=(k,label)=>{const b=el('button','bq-chip'+(k===''?' is-on':''),label);b.type='button';b.onclick=()=>{theme=k;for(const c of box.children)c.classList.toggle('is-on',c===b);onChange();};return b;};
 box.append(mk('','Tous les thèmes'));
 for(const [k,v] of Object.entries(THEMES))box.append(mk(k,v));
 return {box,get theme(){return theme;}};
}
function tabs(defs,onChange){
 const box=el('div','bq-tabs');box.setAttribute('role','tablist');
 let cur=defs[0][0];
 for(const [k,label] of defs){const b=el('button','bq-tab'+(k===cur?' is-on':''),label);b.type='button';b.setAttribute('role','tab');b.setAttribute('aria-selected',String(k===cur));b.onclick=()=>{cur=k;for(const c of box.children){const on=c===b;c.classList.toggle('is-on',on);c.setAttribute('aria-selected',String(on));}onChange();};box.append(b);}
 return {box,get value(){return cur;}};
}
const byTop=(a,b)=>(b.likeCount||0)-(a.likeCount||0)||(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0);
const byRecent=(a,b)=>(b.createdAt?.seconds||9e9)-(a.createdAt?.seconds||9e9);
function section(cls,title,sub){const s=el('section','bq-block '+cls);const h=el('h2','bq-block-title',title);s.append(h);if(sub)s.append(el('p','bq-block-sub',sub));return s;}
function sticker(name,cls){const i=el('img','bq-sticker '+cls);i.src='images/stickers-bq/'+name+'.webp';i.alt='';i.setAttribute('aria-hidden','true');i.loading='lazy';return i;}

// ---------- Page FAQ d'un livre ----------
export function mountFaq(host,book){
 host.replaceChildren();
 document.title='FAQ · '+book.title+' · Bouquinote';
 // Bandeau : illustrations en fond, encadré au centre
 const hero=el('header','bq-banner bq-banner--2 bq-banner--bleu bq-faq-banner');
 const bg=el('div','bq-banner-bg');bg.setAttribute('aria-hidden','true');
 for(const n of ['bn-telephone-rose','bn-conversation']){const i=el('img');i.src='images/stickers-bq/'+n+'.webp';i.alt='';bg.append(i);}
 const card=el('div','bq-banner-card');
 const head=el('div','bq-faq-headline');
 if(book.cover){const img=el('img','bq-faq-mini');img.src=book.cover;img.alt='';head.append(img);}
 const tt=el('div','bq-faq-tt');
 const kick=el('p','bq-banner-label','FAQ du livre');
 const h1=el('h1','bq-faq-title',book.title);
 const by=el('p','bq-faq-author',book.author||'');
 tt.append(kick,h1,by);head.append(tt);
 const stats=el('p','bq-faq-stats','Chargement des questions…');
 const go=el('div','bq-banner-actions');
 const ask=el('a','btn','Poser une question');ask.href='#poser';
 const back=el('a','btn secondary','Retour à la fiche');back.href='livre.html?id='+encodeURIComponent(book.id);
 go.append(ask,back);
 card.append(head,stats,go);hero.append(bg,card);
 // Sommaire des sections
 const nav=el('nav','bq-sections');nav.setAttribute('aria-label','Sections de la FAQ');
 const navItem=(id,num,label)=>{const a=el('a','');a.href='#'+id;a.append(el('span','bq-sec-n',num),document.createTextNode(label));a.onclick=e=>{e.preventDefault();document.getElementById(id)?.scrollIntoView({behavior:'smooth',block:'start'});};return a;};
 const navEss=navItem('faq-essentiel','1','L’essentiel');
 nav.append(navEss,navItem('faq-toutes','2','Toutes les questions'),navItem('faq-pistes','3','Pistes de discussion'),navItem('poser','4','Poser ta question'));
 // Blocs
 const essentiel=section('bq-essentiel','1 · L’essentiel','Les questions que les lecteurs se posent le plus, avec la réponse jugée la plus utile.');
 const essList=el('div','bq-faq-list');essentiel.append(essList);essentiel.hidden=true;
 const pistes=section('bq-pistes','3 · Pistes de discussion','Pour un exposé, un club de lecture ou juste pour aller plus loin. Clique pour lancer la discussion.');
 const pGrid=el('div','bq-pistes-grid');pistes.append(pGrid);
 const all=section('bq-all','2 · Toutes les questions','Classées par les lecteurs : les plus demandées en haut.');
 essentiel.id='faq-essentiel';pistes.id='faq-pistes';all.id='faq-toutes';
 const tb=tabs([['top','Les plus demandées'],['recent','Récentes'],['open','Sans réponse']],draw);
 const ch=chips(draw);
 const status=el('p','bq-q-muted');status.setAttribute('role','status');
 const list=el('div','bq-q-list');
 all.append(tb.box,ch.box,status,list);
 let items=[];
 const form=askForm(book,()=>items,load);
 const formWrap=el('div','bq-ask-wrap');formWrap.append(form);
 host.append(hero,nav,essentiel,all,pistes,formWrap);
 ask.onclick=e=>{e.preventDefault();form.scrollIntoView({behavior:'smooth',block:'center'});};

 function drawPistes(){
  pGrid.replaceChildren();
  for(const [theme,text] of prompts(book)){
   const card=el('article','bq-piste');
   card.append(el('span','bq-theme',THEMES[theme]),el('p','bq-piste-text',text));
   const existing=items.find(q=>norm(q.text)===norm(text));
   const b=el('button','bq-piste-go',existing?'Voir la discussion →':'Lancer la discussion →');b.type='button';
   b.onclick=()=>{if(existing){const c=document.getElementById('q-'+existing.id);c?.scrollIntoView({behavior:'smooth',block:'center'});c?.open?.();}else form.prefill(theme,text);};
   card.append(b);pGrid.append(card);
  }
 }
 async function drawEssentiel(){
  const top=[...items].filter(q=>q.answers>0&&!q.spoiler).sort(byTop).slice(0,5);
  essentiel.hidden=!top.length;navEss.hidden=!top.length;essList.replaceChildren();
  for(const q of top){
   const d=el('details','bq-faq-item');const s=el('summary');
   s.append(el('span','bq-faq-q',q.text),el('span','bq-faq-n',(q.likeCount||0)+' lecteur'+((q.likeCount||0)>1?'s':'')+' · '+q.answers+' réponse'+(q.answers>1?'s':'')));
   d.append(s);const body=el('div','bq-faq-a');d.append(body);essList.append(d);
   d.addEventListener('toggle',async()=>{if(!d.open||body.dataset.done)return;body.dataset.done=1;body.append(el('p','bq-q-muted','…'));const a=await bestAnswer(q.id);body.replaceChildren();
    if(a){body.append(el('p','bq-faq-a-text',a.text),el('p','bq-q-meta','Réponse de '+(a.authorName||'Membre Bouquinote')));}
    const more=el('a','bq-link','Voir toute la discussion');more.href='#q-'+q.id;more.onclick=e=>{e.preventDefault();const c=document.getElementById('q-'+q.id);c?.scrollIntoView({behavior:'smooth',block:'center'});c?.open?.();};body.append(more);});
  }
  essList.firstChild&&(essList.firstChild.open=true);
 }
 function draw(){
  list.replaceChildren();
  let shown=items.filter(q=>!ch.theme||q.theme===ch.theme);
  if(tb.value==='open')shown=shown.filter(q=>!q.answers);
  shown.sort(tb.value==='recent'?byRecent:byTop);
  status.textContent=!items.length?'Aucune question pour l’instant. Lance une piste de discussion ou pose la première question !':!shown.length?(tb.value==='open'?'Toutes les questions ont au moins une réponse ✦':'Aucune question dans ce thème.'):'';
  for(const q of shown)list.append(questionCard(q,{onChange:load}));
 }
 async function load(){
  try{
   const snap=await getDocs(query(collection(db,'book_questions'),where('bookId','==',book.id),limit(200)));
   items=snap.docs.map(d=>({id:d.id,...d.data()}));
   await Promise.all(items.map(async q=>{q.answers=await answerCount(q.id);}));
   const nA=items.reduce((s,q)=>s+q.answers,0);
   stats.textContent=items.length?items.length+' question'+(items.length>1?'s':'')+' · '+nA+' réponse'+(nA>1?'s':''):'Pas encore de question : à toi de lancer la discussion.';
   draw();drawPistes();drawEssentiel();
   if(location.hash.startsWith('#q-')){const c=document.getElementById(location.hash.slice(1));if(c){c.scrollIntoView({block:'center'});c.open?.();}}
  }catch(e){status.textContent=friendly(e);stats.textContent='';drawPistes();}
 }
 const sync=()=>draw();listeners.add(sync);
 drawPistes();load();
}

// ---------- Aperçu + bouton sur la fiche livre ----------
export function mountTeaser(host,book){
 host.hidden=false;host.className='bq-teaser';host.replaceChildren();
 const href=faqHref(book.id);
 const txt=el('div','bq-teaser-text');
 const kick=el('p','bq-qh-label','FAQ du livre');
 const line=el('p','bq-teaser-line','Les questions des lecteurs sur ce livre, et les réponses les plus utiles.');
 const top=el('p','bq-teaser-top');
 const btn=el('a','btn','Ouvrir la FAQ du livre');btn.href=href;
 txt.append(kick,line,top,btn);
 host.append(sticker('megaphone','bq-st-teaser'),txt);
 // bouton dans les actions de la fiche
 const addAction=()=>{
  if(document.querySelector('.bq-faq-action'))return true;
  const zone=document.querySelector('#book-detail .book-file-actions')||document.querySelector('#book-detail .album-heading');
  if(!zone)return false;
  const a=el('a','book-file-action bq-faq-action');a.href=href;
  const g=el('span','bq-faq-glyph','?');g.setAttribute('aria-hidden','true');
  const t=el('span');const strong=el('strong','','FAQ du livre');const small=el('small','','Questions des lecteurs');t.append(strong,small);a.append(g,t);
  zone.append(a);a.small=small;return true;
 };
 let tries=0;const tick=()=>{if(!addAction()&&tries++<40)setTimeout(tick,250);};tick();
 getDocs(query(collection(db,'book_questions'),where('bookId','==',book.id),limit(200))).then(snap=>{
  const items=snap.docs.map(d=>({id:d.id,...d.data()})).sort(byTop);
  const n=items.length;
  line.textContent=n?n+' question'+(n>1?'s':'')+' de lecteurs sur ce livre.':'Pas encore de question sur ce livre : pose la première !';
  const best=items.find(q=>!q.spoiler);
  if(best){top.replaceChildren(el('span','bq-teaser-label','La plus demandée'),document.createTextNode(' « '+best.text+' »'));}
  const sm=document.querySelector('.bq-faq-action small');if(sm)sm.textContent=n?n+' question'+(n>1?'s':''):'Pose la première question';
 }).catch(()=>{});
}

// ---------- Page d'accueil des questions ----------
export function mountHub(host,books){
 host.replaceChildren();host.classList.add('bq-hub');
 const byId=new Map(books.map(b=>[b.id,b]));
 // 1. Trouver la FAQ d'un livre
 const find=section('bq-find','Trouve la FAQ d’un livre');
 const f=el('form','bq-find-form');
 const input=el('input','bq-search');input.type='search';input.setAttribute('list','bq-books');input.placeholder='Titre du livre ou auteur';input.setAttribute('aria-label','Titre du livre');
 const dl=el('datalist');dl.id='bq-books';for(const b of books)dl.append(new Option(b.title+(b.author?' — '+b.author:'')));
 const go=el('button','btn','Ouvrir la FAQ');
 const msg=el('p','bq-q-muted');msg.setAttribute('role','status');
 f.append(input,dl,go);find.append(f,msg);
 f.onsubmit=e=>{e.preventDefault();const v=norm(input.value.split(' — ')[0].trim());if(!v)return;
  const b=books.find(x=>norm(x.title)===v)||books.find(x=>norm(x.title).includes(v)||norm(x.author).includes(v));
  if(b)location.href=faqHref(b.id);else msg.textContent='Aucun livre trouvé. Essaie un autre mot du titre.';};
 // 2. Questions du moment
 const hot=section('bq-hot','Les questions du moment','Celles que le plus de lecteurs se posent.');
 const hotList=el('div','bq-hot-list');hot.append(hotList);
 // 3. Livres les plus discutés
 const books3=section('bq-books3','Les livres dont on parle');
 const bGrid=el('div','bq-book-grid');books3.append(bGrid);books3.hidden=true;
 // 4. Sans réponse
 const open=section('bq-open','Sans réponse : aide un lecteur','Tu as lu le livre ? Ta réponse peut débloquer quelqu’un.');
 const openList=el('div','bq-hot-list');open.append(openList);open.hidden=true;
 const status=el('p','bq-q-muted');status.setAttribute('role','status');hot.append(status);
 const slot=document.getElementById('bq-hero-find');
 if(slot){slot.append(f,msg);host.append(hot,books3,open);}else host.append(find,hot,books3,open);
 const mini=(q,label)=>{
  const a=el('a','bq-mini');a.href=faqHref(q.bookId,'#q-'+q.id);
  a.append(el('span','bq-theme',THEMES[q.theme]||'Question'),el('strong','bq-mini-q',q.spoiler?'⚠ Question avec révélations':q.text),el('span','bq-mini-book',q.bookTitle||''),el('span','bq-mini-n',label));
  return a;
 };
 getDocs(query(collection(db,'book_questions'),orderBy('likeCount','desc'),limit(200))).then(async snap=>{
  const items=snap.docs.map(d=>({id:d.id,...d.data()}));
  if(!items.length){status.textContent='Aucune question pour l’instant. Ouvre la FAQ d’un livre et pose la première !';return;}
  for(const q of items.slice(0,8))hotList.append(mini(q,'♥ '+(q.likeCount||0)+' ont la même question'));
  const counts=new Map();for(const q of items)counts.set(q.bookId,(counts.get(q.bookId)||0)+1);
  const top=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,6);
  for(const [id,n] of top){const b=byId.get(id);const title=b?.title||items.find(q=>q.bookId===id)?.bookTitle||'Livre';
   const a=el('a','bq-book-card');a.href=faqHref(id);
   if(b?.cover){const i=el('img');i.src=b.cover;i.alt='';i.loading='lazy';a.append(i);}
   a.append(el('strong','',title),el('span','',n+' question'+(n>1?'s':'')));bGrid.append(a);}
  books3.hidden=!top.length;
  const recent=[...items].sort(byRecent).slice(0,40);
  await Promise.all(recent.map(async q=>{q.answers=await answerCount(q.id);}));
  const unanswered=recent.filter(q=>!q.answers).slice(0,6);
  for(const q of unanswered)openList.append(mini(q,'Répondre →'));
  open.hidden=!unanswered.length;
 }).catch(e=>{status.textContent=friendly(e);});
}

// ---------- Démarrage automatique ----------
function waitBooks(){
 return new Promise(resolve=>{
  const t0=Date.now();
  const tick=()=>{let books=[];try{books=typeof state!=='undefined'&&Array.isArray(state.books)?state.books:[];}catch{}
   if(books.length||Date.now()-t0>9000)resolve(books);else setTimeout(tick,250);};
  tick();
 });
}
const findBook=(books,id)=>books.find(x=>x.id===id||x.id==='notices-'+id||'notices-'+x.id===id);
const pick=b=>({id:b.id,title:b.title,author:b.author||'',cover:b.cover||'',genre:b.genre||''});
const bookHost=document.getElementById('questions-livre');
if(bookHost){
 const id=new URLSearchParams(location.search).get('id');
 if(id)waitBooks().then(books=>{
  const b=findBook(books,id);
  const title=b?.title||document.querySelector('#book-detail h1')?.textContent?.trim();
  if(title)mountTeaser(bookHost,b?pick(b):{id,title});
 });
}
const faqHost=document.getElementById('faq-livre');
if(faqHost){
 const id=new URLSearchParams(location.search).get('id');
 if(!id){faqHost.replaceChildren(el('p','bq-q-muted','Choisis un livre depuis la page Questions.'));}
 else waitBooks().then(books=>{
  const b=findBook(books,id);
  if(b)mountFaq(faqHost,pick(b));
  else faqHost.replaceChildren(el('p','bq-q-muted','Ce livre est introuvable. '),Object.assign(el('a','btn','Voir toutes les questions'),{href:'questions.html'}));
 });
}
const hubHost=document.getElementById('questions-hub');
if(hubHost)waitBooks().then(books=>mountHub(hubHost,books.filter(b=>!b.quentinOnly).map(pick)));
