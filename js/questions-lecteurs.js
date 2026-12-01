// Questions des lecteurs : une FAQ vivante par livre, classée par thème.
// Les questions et les réponses les plus aimées remontent en premier.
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

function likeButton(path,count,onDone){
 const b=el('button','bq-like');b.type='button';
 let liked=false,n=count;
 const draw=()=>{b.textContent=(liked?'♥ ':'♡ ')+n;b.setAttribute('aria-pressed',String(liked));b.setAttribute('aria-label',(liked?'Retirer mon j’aime':'J’aime')+' · '+n);b.classList.toggle('is-on',liked);};
 likedBy(path).then(v=>{liked=v;draw();});
 b.onclick=async()=>{
  if(!account){location.href='connexion-firebase.html?retour='+encodeURIComponent(location.pathname+location.search);return;}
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
  if(i===0&&(a.likeCount||0)>0)item.append(el('span','bq-best','✦ Réponse la plus aimée'));
  item.append(authorLine(a),el('p','bq-answer-text',a.text));
  const row=el('div','bq-q-actions');
  row.append(likeButton(['book_questions',qid,'answers',a.id],a.likeCount||0));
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
  const a=el('a','bq-link','Connecte-toi pour répondre');a.href='connexion-firebase.html';box.append(a);
 }
}

function questionCard(q,{showBook,onChange}){
 const card=el('article','bq-question');
 const head=el('div','bq-q-head');
 head.append(el('span','bq-theme',THEMES[q.theme]||'Question'));
 if(showBook&&q.bookTitle){const a=el('a','bq-q-book',q.bookTitle);a.href='livre.html?id='+encodeURIComponent(q.bookId)+'#questions-livre';head.append(a);}
 card.append(head);
 const text=el('h3','bq-q-text',q.text);
 if(q.spoiler){
  card.classList.add('has-spoiler');
  const reveal=el('button','bq-spoiler','⚠ Contient des révélations · Afficher');reveal.type='button';
  reveal.onclick=()=>{card.classList.remove('has-spoiler');reveal.remove();};
  card.append(reveal);
 }
 card.append(text,authorLine(q));
 const actions=el('div','bq-q-actions');
 actions.append(likeButton(['book_questions',q.id],q.likeCount||0,onChange));
 const toggle=el('button','bq-answers-toggle','Réponses');toggle.type='button';toggle.setAttribute('aria-expanded','false');
 const box=el('div','bq-answers');box.hidden=true;
 const count=()=>getCountFromServer(collection(db,'book_questions',q.id,'answers')).then(s=>{const n=s.data().count;toggle.textContent=n?n+' réponse'+(n>1?'s':''):'Répondre';}).catch(()=>{toggle.textContent='Réponses';});
 count();
 toggle.onclick=()=>{const open=box.hidden;box.hidden=!open;toggle.setAttribute('aria-expanded',String(open));if(open)renderAnswers(q.id,box,count);};
 actions.append(toggle);
 if(account&&(q.authorUid===account.uid||isModerator())){
  const del=el('button','bq-link','Supprimer');del.type='button';
  del.onclick=async()=>{if(!confirmInline(del))return;try{await deleteDoc(doc(db,'book_questions',q.id));card.remove();}catch(e){del.textContent=friendly(e);}};
  actions.append(del);
 }
 card.append(actions,box);
 return card;
}
function confirmInline(btn){if(btn.dataset.sure)return true;btn.dataset.sure='1';btn.textContent='Confirmer la suppression';setTimeout(()=>{delete btn.dataset.sure;btn.textContent='Supprimer';},4000);return false;}

function askForm(getBook,onDone){
 const form=el('form','bq-ask');
 const title=el('h3','', 'Pose ta question');
 form.append(title);
 const bookSlot=el('div','bq-ask-book');form.append(bookSlot);
 const themeLabel=el('label','', 'Thème');
 const sel=el('select');sel.required=true;
 sel.append(new Option('Choisis un thème',''));
 for(const [k,v] of Object.entries(THEMES))sel.append(new Option(v,k));
 themeLabel.append(sel);
 const qLabel=el('label','', 'Ta question');
 const ta=el('textarea');ta.required=true;ta.minLength=8;ta.maxLength=400;ta.rows=2;ta.placeholder='Ex. : Pourquoi le personnage principal finit-il par avouer ?';
 qLabel.append(ta);
 const sp=el('label','bq-check');const cb=el('input');cb.type='checkbox';sp.append(cb,document.createTextNode(' Ma question dévoile la fin ou un rebondissement'));
 const send=el('button','btn','Publier ma question');
 const msg=el('p','bq-q-muted');msg.setAttribute('role','status');
 form.append(themeLabel,qLabel,sp,send,msg);
 form.onsubmit=async e=>{
  e.preventDefault();
  const book=getBook();
  if(!book){msg.textContent='Choisis d’abord le livre.';return;}
  const text=ta.value.trim();if(text.length<8){msg.textContent='Ta question est un peu courte.';return;}
  send.disabled=true;msg.textContent='';
  try{
   await addDoc(collection(db,'book_questions'),{bookId:book.id,bookTitle:book.title.slice(0,200),theme:sel.value,text,spoiler:cb.checked,authorUid:account.uid,authorName:who(),likeCount:0,createdAt:serverTimestamp()});
   ta.value='';cb.checked=false;sel.value='';msg.textContent='Merci ! Ta question est publiée ♡';onDone?.();
  }catch(err){msg.textContent=friendly(err);}
  finally{send.disabled=false;}
 };
 return {form,bookSlot};
}

function toolbar(onChange){
 const bar=el('div','bq-q-toolbar');
 const chips=el('div','bq-chips');chips.setAttribute('role','group');chips.setAttribute('aria-label','Filtrer par thème');
 let theme='',order='top';
 const mk=(k,label)=>{const b=el('button','bq-chip'+(k===''?' is-on':''),label);b.type='button';b.onclick=()=>{theme=k;for(const c of chips.children)c.classList.toggle('is-on',c===b);onChange();};return b;};
 chips.append(mk('','Tous'));
 for(const [k,v] of Object.entries(THEMES))chips.append(mk(k,v));
 const sort=el('select','bq-sort');sort.setAttribute('aria-label','Trier');
 sort.append(new Option('Les plus aimées','top'),new Option('Les plus récentes','recent'));
 sort.onchange=()=>{order=sort.value;onChange();};
 bar.append(chips,sort);
 return {bar,get theme(){return theme;},get order(){return order;}};
}
function sortList(list,order){
 return list.sort(order==='recent'?(a,b)=>(b.createdAt?.seconds||9e9)-(a.createdAt?.seconds||9e9):(a,b)=>(b.likeCount||0)-(a.likeCount||0)||(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
}

// Sur la fiche d'un livre
export function mountBook(host,book){
 host.hidden=false;host.classList.add('bq-questions');
 host.replaceChildren();
 const h=el('h2','', 'Questions des lecteurs');
 const intro=el('p','bq-q-intro','Une question sur ce livre ? Pose-la, réponds aux autres : les plus utiles remontent grâce aux ♡.');
 const tb=toolbar(draw);
 const list=el('div','bq-q-list');
 const status=el('p','bq-q-muted');status.setAttribute('role','status');
 const {form,bookSlot}=askForm(()=>book,load);
 bookSlot.append(el('p','bq-q-muted','À propos de « '+book.title+' »'));
 const login=el('p','bq-q-login');
 host.append(h,intro,tb.bar,status,list,form,login);
 let items=[];
 function draw(){
  list.replaceChildren();
  const shown=sortList(items.filter(q=>!tb.theme||q.theme===tb.theme),tb.order);
  status.textContent=items.length?'':'Aucune question pour l’instant : sois la première personne à en poser une !';
  if(items.length&&!shown.length)status.textContent='Aucune question dans ce thème pour l’instant.';
  for(const q of shown)list.append(questionCard(q,{showBook:false,onChange:load}));
 }
 async function load(){
  try{const snap=await getDocs(query(collection(db,'book_questions'),where('bookId','==',book.id),limit(200)));items=snap.docs.map(d=>({id:d.id,...d.data()}));draw();}
  catch(e){status.textContent=friendly(e);}
 }
 const syncLogin=()=>{form.hidden=!account;login.replaceChildren();if(!account){const a=el('a','btn secondary','Connecte-toi pour poser une question');a.href='connexion-firebase.html';login.append(a);}draw();};
 listeners.add(syncLogin);syncLogin();load();
}

// Page qui rassemble toutes les questions
export function mountHub(host,books){
 host.classList.add('bq-questions','bq-questions-hub');
 const tb=toolbar(draw);
 const search=el('input','bq-search');search.type='search';search.placeholder='Filtrer par titre de livre';search.setAttribute('aria-label','Filtrer par titre de livre');
 search.oninput=draw;
 const list=el('div','bq-q-list');
 const status=el('p','bq-q-muted');status.setAttribute('role','status');
 let chosen=null;
 const {form,bookSlot}=askForm(()=>chosen,load);
 const pick=el('label','', 'Le livre');
 const input=el('input');input.setAttribute('list','bq-books');input.placeholder='Tape le titre du livre';input.required=true;
 const dl=el('datalist');dl.id='bq-books';
 for(const b of books)dl.append(new Option(b.title+(b.author?' — '+b.author:'')));
 input.oninput=()=>{const v=input.value.split(' — ')[0].trim().toLowerCase();chosen=books.find(b=>b.title.toLowerCase()===v)||null;};
 pick.append(input,dl);bookSlot.append(pick);
 const login=el('p','bq-q-login');
 host.append(tb.bar,search,status,list,form,login);
 let items=[];
 function draw(){
  list.replaceChildren();
  const term=search.value.trim().toLowerCase();
  const shown=sortList(items.filter(q=>(!tb.theme||q.theme===tb.theme)&&(!term||String(q.bookTitle||'').toLowerCase().includes(term))),tb.order);
  status.textContent=shown.length?'':(items.length?'Aucune question ne correspond.':'Aucune question pour l’instant : pose la première !');
  for(const q of shown)list.append(questionCard(q,{showBook:true,onChange:load}));
 }
 async function load(){
  try{const snap=await getDocs(query(collection(db,'book_questions'),orderBy('likeCount','desc'),limit(200)));items=snap.docs.map(d=>({id:d.id,...d.data()}));draw();}
  catch(e){status.textContent=friendly(e);}
 }
 const syncLogin=()=>{form.hidden=!account;login.replaceChildren();if(!account){const a=el('a','btn secondary','Connecte-toi pour poser une question');a.href='connexion-firebase.html';login.append(a);}draw();};
 listeners.add(syncLogin);syncLogin();load();
}

// Démarrage automatique selon la page
function waitBooks(){
 return new Promise(resolve=>{
  const t0=Date.now();
  const tick=()=>{let books=[];try{books=typeof state!=='undefined'&&Array.isArray(state.books)?state.books:[];}catch{}
   if(books.length||Date.now()-t0>9000)resolve(books);else setTimeout(tick,250);};
  tick();
 });
}
const bookHost=document.getElementById('questions-livre');
if(bookHost){
 const id=new URLSearchParams(location.search).get('id');
 if(id)waitBooks().then(books=>{
  const b=books.find(x=>x.id===id||x.id==='notices-'+id||'notices-'+x.id===id);
  const title=b?.title||document.querySelector('#book-detail h1')?.textContent?.trim();
  if(title)mountBook(bookHost,{id:b?.id||id,title});
 });
}
const hubHost=document.getElementById('questions-hub');
if(hubHost)waitBooks().then(books=>mountHub(hubHost,books.filter(b=>!b.quentinOnly).map(b=>({id:b.id,title:b.title,author:b.author}))));
