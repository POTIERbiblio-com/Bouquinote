// FAQ des lecteurs : une page par livre (faq-livre.html?id=…), un aperçu sur la fiche,
// et une page d'accueil (questions.html). Les questions les plus demandées remontent.
// Nouvelles discussions enregistrées dans la base sécurisée Supabase. Anciennes discussions Firestore conservées.
import {getApps} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {getFirestore,collection,query,where,orderBy,limit,getDocs,getDoc,addDoc,doc,deleteDoc,runTransaction,serverTimestamp,getCountFromServer,isNewFaqId,faqToggle} from './faq-community.js?v=2';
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
const listeners=new Set();
onAccount(user=>{account=user;for(const fn of listeners)fn();});

function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
const who=()=>account?.displayName?.trim().slice(0,80)||'Membre Bouquinote';
const isModerator=()=>!!account&&isQuentinAccount(account)&&account.emailVerified;
const loginHref=()=>'connexion-firebase.html?retour='+encodeURIComponent(location.pathname.split('/').pop()+location.search+location.hash);
const faqHref=(id,hash='')=>'faq-livre.html?id='+encodeURIComponent(id)+hash;
const qHref=id=>'question.html?q='+encodeURIComponent(id);
const askHref=(sid,theme='',text='')=>'poser-question.html?id='+encodeURIComponent(sid)+(theme?'&theme='+encodeURIComponent(theme):'')+(text?'&texte='+encodeURIComponent(text):'');
const when=t=>t?.toDate?dateFormat.format(t.toDate()):'à l’instant';
function friendly(error){
 const code=String(error?.code||'');
 if(error?.faqMessage)return error.message;
 if(code.includes('permission-denied'))return 'Cette discussion ne peut pas être modifiée pour le moment.';
 if(code.includes('unavailable'))return 'Connexion impossible pour le moment. Vérifie ta connexion et réessaie.';
 return 'Une erreur est survenue. Réessaie dans un instant.';
}

async function toggleLike(path){
 if(!account)throw Object.assign(Error('login'),{code:'login'});
 if(isNewFaqId(path[1]))return faqToggle(path);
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
 const error=el('span','bq-q-muted');error.setAttribute('role','status');
 let liked=false,n=count;
 const word=kind==='question'?'J’ai la même question':'Utile';
 const draw=()=>{b.replaceChildren(el('span','bq-like-ico',liked?'♥':'♡'),document.createTextNode(' '+word+' '),el('span','bq-like-n',String(n)));b.setAttribute('aria-pressed',String(liked));b.classList.toggle('is-on',liked);};
 likedBy(path).then(v=>{liked=v;draw();});
 b.onclick=async()=>{
  if(!account){location.href=loginHref();return;}
  b.disabled=true;error.textContent='';
  try{const result=await toggleLike(path);if(typeof result==='object'){liked=result.liked;n=result.count;}else{liked=result;n=Math.max(0,n+(liked?1:-1));}draw();b.classList.remove('pop');void b.offsetWidth;b.classList.add('pop');onDone?.(n);}
  catch(e){error.textContent=friendly(e);b.after(error);}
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
 try{snap=await getDocs(query(collection(db,'book_questions',qid,'answers'),orderBy('likeCount','desc'),limit(200)));}
 catch(e){box.replaceChildren(el('p','bq-q-muted',friendly(e)));return;}
 const answers=snap.docs.map(d=>({id:d.id,...d.data()})).sort(byTop);
 box.replaceChildren();
 if(!answers.length)box.append(el('p','bq-q-muted','Pas encore de réponse. Lance-toi !'));
 const contributions=el('div','bq-contributions');
 box.append(contributions);
 const rows=new Map();
 function rank(){
  const focused=document.activeElement;
  const keepFocus=contributions.contains(focused);
  answers.sort(byTop).forEach((a,index)=>{
   const {item,badge}=rows.get(a.id);
   const first=index===0&&a.likeCount>0;
   badge.hidden=!first;
   item.classList.toggle('is-best',first);
   contributions.append(item);
  });
  if(keepFocus)focused.focus({preventScroll:true});
 }
 answers.forEach(a=>{
  const item=el('article','bq-answer');
  const badge=el('span','bq-best','✦ La contribution la plus utile');
  rows.set(a.id,{item,badge});
  item.append(badge,el('span','bq-theme',a.isComment?'Commentaire':'Réponse'),authorLine(a),el('p','bq-answer-text',a.text));
  const row=el('div','bq-q-actions');
  row.append(likeButton(['book_questions',qid,'answers',a.id],a.likeCount||0,count=>{a.likeCount=count;rank();},'answer'));
  if(account&&(a.authorUid===account.uid||isModerator())){
   const del=el('button','bq-link','Supprimer');del.type='button';
   del.onclick=async()=>{try{await deleteDoc(doc(db,'book_questions',qid,'answers',a.id));renderAnswers(qid,box,status);status?.();}catch(e){del.textContent=friendly(e);}};
   row.append(del);
  }
  item.append(row);
 });
 rank();
 if(account){
  const form=el('form','bq-answer-form');
  const kindLabel=el('label','','Type de contribution');
  const kind=el('select');kind.append(new Option('Réponse','answer'),new Option('Commentaire','comment'));kindLabel.append(kind);
  const label=el('label','', 'Ton message');
  const ta=el('textarea');ta.required=true;ta.maxLength=1500;ta.rows=2;ta.placeholder='Partage ton avis, un passage, une piste…';
  label.append(ta);
  const send=el('button','btn','Publier la réponse');
  kind.onchange=()=>{send.textContent=kind.value==='comment'?'Publier le commentaire':'Publier la réponse';};
  const msg=el('p','bq-q-muted');msg.setAttribute('role','status');
  if(isNewFaqId(qid))form.append(kindLabel);
  else{label.firstChild.textContent='Ta réponse ou ton commentaire';send.textContent='Publier le message';}
  form.append(label,send,msg);
  form.onsubmit=async e=>{
   e.preventDefault();const text=ta.value.trim();if(text.length<2)return;
   send.disabled=true;
   try{await addDoc(collection(db,'book_questions',qid,'answers'),{text,...(kind.value==='comment'?{isComment:true}:{}),authorUid:account.uid,authorName:who(),likeCount:0,createdAt:serverTimestamp()});ta.value='';await renderAnswers(qid,box,status);status?.();}
   catch(err){msg.textContent=friendly(err);}
   finally{send.disabled=false;}
  };
  box.append(form);
 }else{
  const a=el('a','bq-link','Connecte-toi avec ton compte gratuit pour répondre ou commenter');a.href=loginHref();box.append(a);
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
async function bestAnswer(id){try{const answers=collection(db,'book_questions',id,'answers');const ranked=[orderBy('likeCount','desc'),limit(1)];if(isNewFaqId(id))ranked.unshift(where('isComment','==',false));const s=await getDocs(query(answers,...ranked));return s.docs[0]?{id:s.docs[0].id,...s.docs[0].data()}:null;}catch{return null;}}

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


// ---------- Sujets de FAQ : livre, auteur, genre, rayon ----------
const G=()=>{try{return typeof GENRES!=='undefined'?GENRES:{};}catch{return {};}};
const genreLabel=g=>G()[g]?.[0]||g;
const rayonLabel=(g,s)=>G()[g]?.[1]?.[s]||'';
const KIND={livre:'FAQ du livre',auteur:'FAQ de l’auteur',genre:'FAQ du genre',rayon:'FAQ du rayon'};
function subjectFromId(id,books){
 if(id.startsWith('auteur:')){const name=id.slice(7);const list=books.filter(b=>norm(b.author)===norm(name));return {kind:'auteur',id:'auteur:'+(list[0]?.author||name),title:list[0]?.author||name,books:list};}
 if(id.startsWith('genre:')){const g=id.slice(6);if(!G()[g])return null;return {kind:'genre',id,title:genreLabel(g),genre:g,books:books.filter(b=>b.genre===g)};}
 if(id.startsWith('rayon:')){const [g,s]=id.slice(6).split(':');const label=rayonLabel(g,s);if(!label)return null;return {kind:'rayon',id,title:label,parent:genreLabel(g),genre:g,sub:s,books:books.filter(b=>b.genre===g&&String(b.sub)===String(s))};}
 const b=books.find(x=>x.id===id||x.faqId===id||x.aliases?.includes(id)||x.id==='notices-'+id||'notices-'+x.id===id);
 return b?{kind:'livre',...b,bookId:b.id,id:b.faqId||b.id,books:[b]}:null;
}
const backLink=s=>s.kind==='livre'?['Retour à la fiche','livre.html?id='+encodeURIComponent(s.bookId||s.id)]:s.kind==='genre'?['Voir le genre',s.genre+'.html']:s.kind==='rayon'?['Voir le rayon','livres-'+s.genre+'-'+s.sub+'.html']:['Ses livres','mes-livres.html?q='+encodeURIComponent(s.title)];

// Pistes de discussion : pour que la FAQ ne soit jamais vide (cours, club de lecture)
const PRATIQUE=new Set(['savoirs','vie-et-societe','creativite','spiritualites']);
function prompts(s){
 if(s.kind==='auteur')return [
  ['conseils','Par quel livre de cet auteur conseillerais-tu de commencer ?'],
  ['idees','Quel thème revient dans toute son œuvre ?'],
  ['style','Comment décrirais-tu son style en quelques mots ?'],
  ['contexte','Que faut-il savoir sur sa vie pour mieux comprendre ses livres ?']];
 if(s.kind==='genre'||s.kind==='rayon')return [
  ['conseils','Quel livre de ce '+(s.kind==='genre'?'genre':'rayon')+' conseillerais-tu pour débuter ?'],
  ['conseils','Un livre méconnu de ce '+(s.kind==='genre'?'genre':'rayon')+' à recommander ?'],
  ['idees','Qu’est-ce qui fait un bon livre dans ce '+(s.kind==='genre'?'genre':'rayon')+', selon toi ?'],
  ['style','Quel auteur t’a fait aimer ce '+(s.kind==='genre'?'genre':'rayon')+' ?']];
 if(PRATIQUE.has(s.genre))return [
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

// ---------- Recherche : livres, auteurs, genres, rayons ----------
export function faqSearch(books,{placeholder='Un livre, un auteur, un genre…'}={}){
 const wrap=el('form','bq-ac');wrap.setAttribute('role','search');
 const input=el('input','bq-search');input.type='search';input.placeholder=placeholder;input.autocomplete='off';
 input.setAttribute('aria-label','Chercher une FAQ : livre, auteur, genre ou rayon');input.setAttribute('role','combobox');input.setAttribute('aria-expanded','false');input.setAttribute('aria-controls','bq-ac-list');
 const go=el('button','btn','Ouvrir la FAQ');
 const list=el('div','bq-ac-list');list.id='bq-ac-list';list.setAttribute('role','listbox');list.hidden=true;
 const msg=el('p','bq-q-muted');msg.setAttribute('role','status');
 wrap.append(input,go,list,msg);
 // index
 const authors=new Map();for(const b of books){if(!b.author)continue;const k=norm(b.author);const a=authors.get(k)||{name:b.author,n:0};a.n++;authors.set(k,a);}
 const entries=[];
 for(const b of books)entries.push({type:'Livre',label:b.title,hint:b.author,cover:b.cover,id:b.faqId||b.id,key:norm(b.title+' '+b.author)});
 for(const a of authors.values())entries.push({type:'Auteur',label:a.name,hint:a.n+' livre'+(a.n>1?'s':''),id:'auteur:'+a.name,key:norm(a.name)});
 for(const [g,[label,subs]] of Object.entries(G())){if(g==='a-classer')continue;entries.push({type:'Genre',label,hint:'Genre',id:'genre:'+g,key:norm(label)});
  (subs||[]).forEach((s,i)=>entries.push({type:'Rayon',label:s,hint:label,id:'rayon:'+g+':'+i,key:norm(s+' '+label)}));}
 let shown=[],cur=-1;
 const score=(e,q)=>{const ws=q.split(/\s+/).filter(Boolean);if(!ws.every(w=>e.key.includes(w)))return 0;return (norm(e.label).startsWith(q)?3:1)+(e.type==='Livre'?0:.5);};
 const render=()=>{
  const q=norm(input.value.trim());list.replaceChildren();cur=-1;
  if(q.length<2){list.hidden=true;input.setAttribute('aria-expanded','false');shown=[];return;}
  const groups={Livre:5,Auteur:3,Genre:3,Rayon:4};
  shown=[];
  for(const t of Object.keys(groups)){
   const r=entries.filter(e=>e.type===t).map(e=>[score(e,q),e]).filter(x=>x[0]).sort((a,b)=>b[0]-a[0]).slice(0,groups[t]).map(x=>x[1]);
   if(!r.length)continue;
   list.append(el('p','bq-ac-group',{Livre:'Livres',Auteur:'Auteurs',Genre:'Genres',Rayon:'Rayons'}[t]));
   for(const e of r){
    const o=el('a','bq-ac-item');o.href=faqHref(e.id);o.setAttribute('role','option');o.id='bq-ac-'+shown.length;
    if(e.cover){const i=el('img');i.src=e.cover;i.alt='';i.loading='lazy';o.append(i);}else o.append(el('span','bq-ac-ico',{Auteur:'✎',Genre:'◆',Rayon:'▤'}[e.type]||'?'));
    const t2=el('span','bq-ac-t');t2.append(el('strong','',e.label),el('small','',e.hint||''));o.append(t2);
    list.append(o);shown.push(o);
   }
  }
  if(!shown.length)list.append(el('p','bq-ac-empty','Aucun résultat. Essaie un autre mot.'));
  list.hidden=false;input.setAttribute('aria-expanded','true');
 };
 const move=d=>{if(!shown.length)return;cur=(cur+d+shown.length)%shown.length;shown.forEach((o,i)=>o.classList.toggle('is-on',i===cur));input.setAttribute('aria-activedescendant',shown[cur].id);shown[cur].scrollIntoView({block:'nearest'});};
 input.oninput=render;input.onfocus=render;
 input.onkeydown=e=>{if(e.key==='ArrowDown'){e.preventDefault();move(1);}else if(e.key==='ArrowUp'){e.preventDefault();move(-1);}else if(e.key==='Escape'){list.hidden=true;}};
 document.addEventListener('click',e=>{if(!wrap.contains(e.target))list.hidden=true;});
 wrap.onsubmit=e=>{e.preventDefault();render();const t=shown[Math.max(cur,0)];if(t)location.href=t.href;else msg.textContent='Aucun résultat. Essaie un autre mot du titre, l’auteur ou le genre.';};
 return wrap;
}

function askForm(book,getItems,onDone){
 const form=el('form','bq-ask');form.id='poser';
 const ht=el('h2','bq-block-title');ht.append(el('span','bq-block-n',''),el('span','','Pose ta question'));
 form.append(ht,el('p','bq-block-sub','À propos de « '+book.title+' ». Une question claire = de meilleures réponses.'));
 const themeLabel=el('label','', 'Thème');
 const sel=el('select');sel.required=true;
 sel.append(new Option('Choisis un thème',''));
 for(const [k,v] of Object.entries(THEMES))sel.append(new Option(v,k));
 themeLabel.append(sel);
 const qLabel=el('label','', 'Ta question');
 const ta=el('textarea');ta.required=true;ta.minLength=8;ta.maxLength=400;ta.rows=3;ta.placeholder='Ex. : Pourquoi le personnage principal finit-il par avouer ?';
 qLabel.append(ta);
 const draftKey='bouquinote-faq-draft:'+book.id;
 const dup=el('div','bq-dup');dup.hidden=true;dup.setAttribute('aria-live','polite');
 ta.oninput=()=>{
  const m=similar(ta.value,getItems());dup.replaceChildren();dup.hidden=!m.length;if(!m.length)return;
  dup.append(el('p','bq-dup-title','Ta question existe peut-être déjà :'));
  for(const q of m){const row=el('div','bq-dup-row');const a=el('a','',q.text);a.href=qHref(q.id);row.append(a,likeButton(['book_questions',q.id],q.likeCount||0,null,'question'));dup.append(row);}
 };
 const sp=el('label','bq-check');const cb=el('input');cb.type='checkbox';sp.append(cb,document.createTextNode(' Ma question révèle la fin ou un rebondissement'));
 const send=el('button','btn','Publier ma question');
 const msg=el('p','bq-q-muted');msg.setAttribute('role','status');
 try{const draft=JSON.parse(sessionStorage.getItem(draftKey));if(draft){sel.value=draft.theme;ta.value=draft.text;cb.checked=draft.spoiler;}}catch{}
 form.append(themeLabel,qLabel,dup,sp,send,msg);
 form.onsubmit=async e=>{
  e.preventDefault();
  if(!account){try{sessionStorage.setItem(draftKey,JSON.stringify({theme:sel.value,text:ta.value,spoiler:cb.checked}));}catch{}location.href=loginHref();return;}
  const text=ta.value.trim();if(text.length<8){msg.textContent='Ta question est un peu courte.';return;}
  send.disabled=true;msg.textContent='';
  try{
   const ref=await addDoc(collection(db,'book_questions'),{bookId:book.id,bookTitle:book.title.slice(0,200),theme:sel.value,text,spoiler:cb.checked,authorUid:account.uid,authorName:who(),likeCount:0,createdAt:serverTimestamp()});
   try{sessionStorage.removeItem(draftKey);}catch{}
   ta.value='';cb.checked=false;sel.value='';dup.hidden=true;msg.textContent='Merci ! Ta question est publiée ♡';onDone?.(ref.id);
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
 box.append(mk('','Tous'));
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
function section(cls,title,sub){const s=el('section','bq-block '+cls);const h=el('h2','bq-block-title');h.append(el('span','bq-block-n',''),el('span','',title));s.append(h);if(sub)s.append(el('p','bq-block-sub',sub));return s;}
function emptyCard(text,cta){const d=el('div','bq-empty');d.append(el('p','',text));if(cta)d.append(cta);
 return d;}
function filterRow(label,node){const r=el('div','bq-filter-row');r.append(el('span','bq-filter-l',label),node);return r;}
const bookCard=b=>{const a=el('a','bq-book-card');a.href=faqHref(b.faqId||b.id);if(b.cover){const i=el('img');i.src=b.cover;i.alt='';i.loading='lazy';a.append(i);}a.append(el('strong','',b.title),el('span','','FAQ du livre →'));return a;};

// ---------- Illustrations autour des sections ----------
function deco(name,cls=''){const f=el('figure','bq-deco '+cls);f.setAttribute('aria-hidden','true');const i=el('img');i.src='images/stickers-bq/'+name+'.webp';i.alt='';f.append(i);return f;}
function questionLink(q,{showBook,onVote}={}){
 const c=el('article','bq-qlink'+(q.spoiler?' has-spoiler':''));
 c.dataset.questionId=q.id;
 const head=el('div','bq-q-head');head.append(el('span','bq-theme',THEMES[q.theme]||'Question'));
 if(showBook&&q.bookTitle)head.append(el('span','bq-q-book',q.bookTitle));
 const h=el('h3','bq-q-text');const a=el('a','bq-qlink-a',q.spoiler?'⚠ Question avec révélations · ouvrir pour la lire':q.text);a.href=qHref(q.id);h.append(a);
 const foot=el('div','bq-qlink-foot');
 const n=typeof q.answers==='number'?q.answers:null;
 foot.append(likeButton(['book_questions',q.id],q.likeCount||0,count=>{q.likeCount=count;onVote?.();},'question'),el('span','bq-qlink-n',n===null?'':n?n+' contribution'+(n>1?'s':''):'Sans réponse'),el('span','bq-qlink-go','Ouvrir la discussion →'));
 c.append(head,h,authorLine(q),foot);
 return c;
}
function subjectHeader(s,label){
 const hero=el('header','bq-banner bq-banner--2 bq-banner--bleu bq-faq-banner');
 const bg=el('div','bq-banner-bg');bg.setAttribute('aria-hidden','true');
 for(const n of ['bn-telephone-rose','bn-conversation']){const i=el('img');i.src='images/stickers-bq/'+n+'.webp';i.alt='';bg.append(i);}
 const card=el('div','bq-banner-card');
 const head=el('div','bq-faq-headline');
 const covers=(s.books||[]).filter(b=>b.cover).slice(0,s.kind==='livre'?1:3);
 if(covers.length){const fan=el('div','bq-faq-fan'+(covers.length>1?' is-many':''));for(const b of covers){const img=el('img','bq-faq-mini');img.src=b.cover;img.alt='';fan.append(img);}head.append(fan);}
 const tt=el('div','bq-faq-tt');
 tt.append(el('p','bq-banner-label',label||KIND[s.kind]),el('h1','bq-faq-title',s.title));
 const subline=s.kind==='livre'?s.author:s.kind==='rayon'?'Rayon du genre '+s.parent:(s.books?.length||0)+' livre'+((s.books?.length||0)>1?'s':'')+' sur Bouquinote';
 if(subline)tt.append(el('p','bq-faq-author',subline));
 head.append(tt);card.append(head);hero.append(bg,card);
 return {hero,card};
}

// ---------- Page 1 : la FAQ (vue d'ensemble) ----------
export function mountFaq(host,s,allBooks){
 host.replaceChildren();
 document.title=KIND[s.kind]+' · '+s.title+' · Bouquinote';
 const crumb=document.querySelector('.crumb [aria-current]');if(crumb)crumb.textContent=KIND[s.kind];
 const {hero,card}=subjectHeader(s);
 const stats=el('p','bq-faq-stats','Chargement des questions…');
 const go=el('div','bq-banner-actions');
 const ask=el('a','btn','Poser une question');ask.href=askHref(s.id);
 const [bl,bh]=backLink(s);const back=el('a','btn secondary',bl);back.href=bh;
 go.append(ask,back);card.append(stats,go);
 const near=el('div','bq-near');
 const link=(label,id)=>{const a=el('a','bq-near-link',label);a.href=faqHref(id);return a;};
 if(s.kind==='livre'){if(s.author)near.append(link('FAQ de l’auteur · '+s.author,'auteur:'+s.author));if(rayonLabel(s.genre,s.sub))near.append(link('FAQ du rayon · '+rayonLabel(s.genre,s.sub),'rayon:'+s.genre+':'+s.sub));}
 if(s.kind==='rayon')near.append(link('FAQ du genre · '+s.parent,'genre:'+s.genre));
 if(s.kind==='genre')(G()[s.genre]?.[1]||[]).forEach((r,i)=>near.append(link(r,'rayon:'+s.genre+':'+i)));
 const other=el('a','bq-near-link is-alt','Chercher une autre FAQ');other.href='questions.html';near.append(other);
 const nav=el('nav','bq-sections');nav.setAttribute('aria-label','Sections de la FAQ');
 const essentiel=section('bq-essentiel','L’essentiel','Les questions que les lecteurs se posent le plus, avec la réponse jugée la plus utile.');
 essentiel.prepend(deco('lectrice-joie','bq-deco-cut'));
 const essList=el('div','bq-faq-list');essentiel.append(essList);essentiel.hidden=true;essentiel.id='faq-essentiel';
 const all=section('bq-all','Les questions des lecteurs','Clique sur une question pour lire les réponses et participer. Vote « J’ai la même question » plutôt que de la reposer.');all.id='faq-toutes';
 all.prepend(deco('rond-chuchotement','bq-deco-rond'));
 const tb=tabs([['top','Les plus demandées'],['recent','Récentes'],['open','Sans réponse']],draw);
 const ch=chips(draw);
 const filters=el('div','bq-filters');filters.append(filterRow('Trier',tb.box),filterRow('Thème',ch.box));
 const status=el('div','bq-status');status.setAttribute('role','status');
 const list=el('div','bq-qlink-list');
 all.append(filters,status,list);
 let related=null,relList=null;
 if(s.kind!=='livre'){related=section('bq-related','Questions sur '+(s.kind==='auteur'?'ses livres':'les livres de ce '+s.kind),'Les discussions ouvertes sur chacun des livres.');related.id='faq-livres';relList=el('div','bq-hot-list');related.append(relList);related.hidden=true;}
 const pistes=section('bq-pistes','Pistes de discussion','Pour un exposé, un club de lecture ou juste pour aller plus loin. Choisis une piste : elle ouvre la page pour poser ta question.');pistes.id='faq-pistes';
 pistes.prepend(deco('rond-carnet','bq-deco-rond'));
 const pGrid=el('div','bq-pistes-grid');pistes.append(pGrid);
 const cta=el('section','bq-block bq-cta');cta.id='faq-poser';
 cta.append(deco('rond-appel','bq-deco-cta'));
 const ctaT=el('div','bq-cta-text');const ctaB=el('a','btn','Poser ma question');ctaB.href=askHref(s.id);
 ctaT.append(el('h2','bq-cta-title','Tu ne trouves pas ta réponse ?'),el('p','','Pose ta question sur une page dédiée : les autres lecteurs pourront y répondre.'),ctaB);cta.append(ctaT);
 let shelf=null;
 if(s.kind!=='livre'&&s.books?.length){shelf=section('bq-shelf',s.kind==='auteur'?'Ses livres':'Les livres de ce '+s.kind,'Chaque livre a aussi sa propre FAQ.');shelf.id='faq-shelf';const g=el('div','bq-book-grid');for(const b of s.books.slice(0,18))g.append(bookCard(b));shelf.append(g);}
 let editorial=null;
 if(s.kind==='livre'&&Array.isArray(s.faq)&&s.faq.length){editorial=section('bq-essentiel','Questions fréquentes sur le livre','Réponses éditoriales, distinctes des discussions publiées par les lecteurs.');editorial.id='faq-editorial';const grid=el('div','bq-faq-list');for(const item of s.faq){const d=el('details','bq-faq-item');d.append(el('summary','bq-faq-q',item.question),el('p','bq-faq-a-text',item.answer));grid.append(d);}editorial.append(grid);}
 const blocks=[editorial,essentiel,all,related,pistes,cta,shelf].filter(Boolean);
 const labels=new Map([[editorial,'Questions fréquentes'],[essentiel,'L’essentiel'],[all,'Les questions'],[related,'Sur les livres'],[pistes,'Pistes'],[cta,'Poser une question'],[shelf,s.kind==='auteur'?'Ses livres':'Les livres']]);
 const renumber=()=>{let n=0;nav.replaceChildren();for(const b of blocks){if(b.hidden)continue;n++;const nEl=b.querySelector('.bq-block-n');if(nEl)nEl.textContent=n;
   const a=el('a','');a.href='#'+b.id;a.append(el('span','bq-sec-n',String(n)),document.createTextNode(labels.get(b)));a.onclick=e=>{e.preventDefault();b.scrollIntoView({behavior:'smooth',block:'start'});};nav.append(a);}};
 host.append(hero,near,nav,...blocks);renumber();
 let items=[],loadError='';
 function drawPistes(){
  pGrid.replaceChildren();
  for(const [theme,text] of prompts(s)){
   const c=el('article','bq-piste');
   c.append(el('span','bq-theme',THEMES[theme]),el('p','bq-piste-text',text));
   const existing=items.find(q=>norm(q.text)===norm(text));
   const b=el('a','bq-piste-go',existing?'Voir la discussion →':'Lancer la discussion →');b.href=existing?qHref(existing.id):askHref(s.id,theme,text);
   c.append(b);pGrid.append(c);
  }
 }
 async function drawEssentiel(){
  const top=[...items].filter(q=>q.answers>0&&!q.spoiler).sort(byTop).slice(0,5);
  essentiel.hidden=!top.length;essList.replaceChildren();renumber();
  for(const q of top){
   const d=el('details','bq-faq-item');const sm=el('summary');
   sm.append(el('span','bq-faq-q',q.text),el('span','bq-faq-n',(q.likeCount||0)+' lecteur'+((q.likeCount||0)>1?'s':'')+' · '+q.answers+' contribution'+(q.answers>1?'s':'')));
   d.append(sm);const body=el('div','bq-faq-a');d.append(body);essList.append(d);
   d.addEventListener('toggle',async()=>{if(!d.open||body.dataset.done)return;body.dataset.done=1;body.append(el('p','bq-q-muted','…'));const a=await bestAnswer(q.id);body.replaceChildren();
    if(a)body.append(el('p','bq-faq-a-text',a.text),el('p','bq-q-meta','Réponse de '+(a.authorName||'Membre Bouquinote')));
    const more=el('a','bq-link','Voir toute la discussion →');more.href=qHref(q.id);body.append(more);});
  }
  essList.firstChild&&(essList.firstChild.open=true);
 }
 function rerankQuestions(){
  if(tb.value==='recent')return;
  const focused=document.activeElement;
  const moveFocus=list.contains(focused);
  const questions=new Map(items.map(q=>[q.id,q]));
  const cards=[...list.children].sort((a,b)=>byTop(questions.get(a.dataset.questionId),questions.get(b.dataset.questionId)));
  list.append(...cards);
  if(moveFocus)focused.focus({preventScroll:true});
  drawEssentiel();
 }
 function draw(){
  list.replaceChildren();status.replaceChildren();
  let shown=items.filter(q=>!ch.theme||q.theme===ch.theme);
  if(tb.value==='open')shown=shown.filter(q=>!q.answers);
  shown.sort(tb.value==='recent'?byRecent:byTop);
  if(loadError){status.append(emptyCard(loadError));return;}
  if(!items.length){const b=el('a','btn','Poser la première question');b.href=askHref(s.id);status.append(emptyCard('Aucune question pour l’instant. Lance une piste de discussion ou pose la première question !',b));}
  else if(!shown.length)status.append(emptyCard(tb.value==='open'?'Toutes les questions ont au moins une contribution':'Aucune question dans ce thème pour l’instant.'));
  for(const q of shown)list.append(questionLink(q,{onVote:rerankQuestions}));
 }
 async function load(){
  try{
   const ref=collection(db,'book_questions');
   const scope=where('bookId','==',s.id);
   const [ranked,recent]=await Promise.all([getDocs(query(ref,scope,orderBy('likeCount','desc'),limit(200))),getDocs(query(ref,scope,limit(200)))]);
   items=[...new Map([...ranked.docs,...recent.docs].map(d=>[d.id,{id:d.id,...d.data()}])).values()];loadError='';
   await Promise.all(items.map(async q=>{q.answers=await answerCount(q.id);}));
   const nA=items.reduce((t,q)=>t+q.answers,0);
   stats.textContent=items.length?items.length+' question'+(items.length>1?'s':'')+' · '+nA+' contribution'+(nA>1?'s':''):'Pas encore de question : à toi de lancer la discussion.';
   draw();drawPistes();drawEssentiel();
  }catch(e){loadError=friendly(e);stats.textContent='';draw();drawPistes();}
  if(related){
   try{
    const ids=new Set(s.books.flatMap(b=>[b.id,b.faqId||b.id]));
    const snap=await getDocs(query(collection(db,'book_questions'),orderBy('likeCount','desc'),limit(200)));
    const rel=snap.docs.map(d=>({id:d.id,...d.data()})).filter(q=>ids.has(q.bookId)).slice(0,8);
    relList.replaceChildren();for(const q of rel)relList.append(mini(q,'♥ '+(q.likeCount||0)+' ont la même question'));
    related.hidden=!rel.length;renumber();
   }catch{}
  }
 }
 listeners.add(()=>draw());
 drawPistes();load();
}

// ---------- Page 2 : poser une question ----------
export function mountAsk(host,s){
 host.replaceChildren();
 document.title='Poser une question · '+s.title+' · Bouquinote';
 const back=el('a','bq-back','← Retour à la '+KIND[s.kind]);back.href=faqHref(s.id);
 const head=el('header','bq-page-head');
 head.append(el('p','bq-banner-label',KIND[s.kind]+' · '+s.title),el('h1','bq-page-title','Pose ta question'),el('p','bq-page-sub','Ta question aura sa propre page : les autres lecteurs pourront y répondre et voter.'));
 const grid=el('div','bq-ask-grid');
 let items=[];
 const form=askForm(s,()=>items,id=>{if(id)location.href=qHref(id);});
 form.querySelector('.bq-block-title')?.remove();form.querySelector('.bq-block-sub')?.remove();
 const panel=el('section','bq-block bq-ask-panel');
 if(!account){const n=el('p','bq-login-note');const a=el('a','','Connecte-toi');a.href=loginHref();n.append(a,document.createTextNode(' pour publier ta question (tu peux déjà l’écrire).'));panel.append(n);}
 panel.append(form);
 const aside=el('aside','bq-ask-aside');
 aside.append(deco('rond-appel','bq-deco-big'));
 const tips=el('div','bq-tips');
 tips.append(el('h2','','Une bonne question'));
 const ul=el('ul');for(const t of ['Un seul sujet par question.','Précise le passage ou le chapitre si besoin.','Coche « révélations » si tu dévoiles la fin.','Regarde si elle existe déjà : vote plutôt que de la reposer.'])ul.append(el('li','',t));
 tips.append(ul);aside.append(tips);
 grid.append(panel,aside);
 host.append(back,head,grid);
 const p=new URLSearchParams(location.search);
 if(p.get('texte')||p.get('theme'))setTimeout(()=>{const sel=form.querySelector('select'),ta=form.querySelector('textarea');if(p.get('theme'))sel.value=p.get('theme');if(p.get('texte')){ta.value=p.get('texte');}ta.dispatchEvent(new Event('input'));},0);
 getDocs(query(collection(db,'book_questions'),where('bookId','==',s.id),limit(200))).then(snap=>{items=snap.docs.map(d=>({id:d.id,...d.data()}));form.querySelector('textarea')?.dispatchEvent(new Event('input'));}).catch(()=>{});
 listeners.add(()=>{const n=panel.querySelector('.bq-login-note');if(account&&n)n.remove();});
}

// ---------- Page 3 : une question et son fil de réponses ----------
export async function mountQuestion(host,qid,books){
 host.replaceChildren(el('p','bq-q-muted','Chargement de la question…'));
 let q;
 try{const d=await getDoc(doc(db,'book_questions',qid));if(!d.exists()){host.replaceChildren(emptyCard('Cette question n’existe plus.',Object.assign(el('a','btn','Voir les questions'),{href:'questions.html'})));return;}q={...d.data(),id:qid};}
 catch(e){host.replaceChildren(emptyCard(friendly(e)));return;}
 const s=subjectFromId(q.bookId,books)||{kind:'livre',id:q.bookId,title:q.bookTitle||'Livre'};
 document.title=q.text.slice(0,70)+' · Bouquinote';
 const back=el('a','bq-back','← '+KIND[s.kind]+' · '+s.title);back.href=faqHref(s.id);
 const head=el('header','bq-qpage-head');
 const txt=el('div','bq-qpage-text');
 txt.append(el('p','bq-banner-label',THEMES[q.theme]||'Question'));
 const h1=el('h1','bq-qpage-title',q.text);
 if(q.spoiler){head.classList.add('has-spoiler');const r=el('button','bq-spoiler','⚠ Cette question révèle un passage clé · Afficher');r.type='button';r.onclick=()=>{head.classList.remove('has-spoiler');r.remove();};txt.append(r);}
 txt.append(h1,authorLine(q));
 const acts=el('div','bq-q-actions');
 acts.append(likeButton(['book_questions',q.id],q.likeCount||0,null,'question'));
 const cnt=el('span','bq-qlink-n','');acts.append(cnt);
 if(account&&(q.authorUid===account.uid||isModerator())){const del=el('button','bq-link','Supprimer la question');del.type='button';del.onclick=async()=>{if(!confirmInline(del))return;try{await deleteDoc(doc(db,'book_questions',q.id));location.href=faqHref(s.id);}catch(e){del.textContent=friendly(e);}};acts.append(del);}
 txt.append(acts);
 head.append(txt,deco('lectrice-curieuse','bq-deco-head'));
 const answers=section('bq-answers-block','Les réponses et commentaires','Les plus utiles en premier. Vote « Utile » pour faire remonter une bonne réponse.');
 answers.prepend(deco('rond-confidences','bq-deco-rond'));
 const box=el('div','bq-answers bq-answers-page');answers.append(box);
 const count=()=>answerCount(q.id).then(n=>{cnt.textContent=n?n+' contribution'+(n>1?'s':''):'Pas encore de réponse ni de commentaire';});
 const more=section('bq-more','Autres questions sur '+s.title);
 const mList=el('div','bq-hot-list');more.append(mList);more.hidden=true;
 const all=el('a','btn secondary','Voir toute la '+KIND[s.kind]);all.href=faqHref(s.id);more.append(all);
 host.replaceChildren(back,head,answers,more);
 let n=0;for(const b of [answers,more]){const e=b.querySelector('.bq-block-n');if(e)e.textContent=++n;}
 renderAnswers(q.id,box,count);count();
 getDocs(query(collection(db,'book_questions'),where('bookId','==',q.bookId),limit(50))).then(snap=>{
  const o=snap.docs.map(d=>({id:d.id,...d.data()})).filter(x=>x.id!==q.id).sort(byTop).slice(0,4);
  for(const x of o)mList.append(mini(x,'♥ '+(x.likeCount||0)+' · Ouvrir →'));more.hidden=!o.length;
 }).catch(()=>{});
}
function mini(q,label){
 const a=el('a','bq-mini');a.href=qHref(q.id);
 a.append(el('span','bq-theme',THEMES[q.theme]||'Question'),el('strong','bq-mini-q',q.spoiler?'⚠ Question avec révélations':q.text),el('span','bq-mini-book',q.bookTitle||''),el('span','bq-mini-n',label));
 return a;
}

// ---------- Aperçu + bouton sur la fiche livre ----------
export function mountTeaser(host,book){
 host.hidden=false;host.className='bq-teaser';host.replaceChildren();
 const href=faqHref(book.id);
 const txt=el('div','bq-teaser-text');
 const line=el('p','bq-teaser-line','Les questions des lecteurs sur ce livre, et les réponses les plus utiles.');
 const top=el('p','bq-teaser-top');
 const btn=el('a','btn','Ouvrir la FAQ du livre');btn.href=href;
 const more=el('p','bq-teaser-more');
 if(book.author){const a=el('a','','FAQ de l’auteur');a.href=faqHref('auteur:'+book.author);more.append(a);}
 if(rayonLabel(book.genre,book.sub)){const a=el('a','','FAQ du rayon '+rayonLabel(book.genre,book.sub));a.href=faqHref('rayon:'+book.genre+':'+book.sub);more.append(a);}
 txt.append(el('p','bq-banner-label','FAQ du livre'),line,top,btn,more);
 const img=el('img','bq-teaser-art');img.src='images/stickers-bq/bn-confidences-roses.webp';img.alt='';img.setAttribute('aria-hidden','true');img.loading='lazy';
 host.append(img,txt);
 const addAction=()=>{
  if(document.querySelector('.bq-faq-action'))return true;
  const zone=document.querySelector('#book-detail .book-file-actions')||document.querySelector('#book-detail .album-heading');
  if(!zone)return false;
  const a=el('a','book-file-action bq-faq-action');a.href=href;
  const g=el('span','bq-faq-glyph','?');g.setAttribute('aria-hidden','true');
  const t=el('span');t.append(el('strong','','FAQ du livre'),el('small','','Questions des lecteurs'));a.append(g,t);
  zone.append(a);return true;
 };
 let tries=0;const tick=()=>{if(!addAction()&&tries++<40)setTimeout(tick,250);};tick();
 getDocs(query(collection(db,'book_questions'),where('bookId','==',book.id),limit(200))).then(snap=>{
  const items=snap.docs.map(d=>({id:d.id,...d.data()})).sort(byTop);
  const n=items.length;
  line.textContent=n?n+' question'+(n>1?'s':'')+' de lecteurs sur ce livre.':'Pas encore de question sur ce livre : pose la première !';
  const best=items.find(q=>!q.spoiler);
  if(best)top.replaceChildren(el('span','bq-teaser-label','La plus demandée'),document.createTextNode(' « '+best.text+' »'));
  const sm=document.querySelector('.bq-faq-action small');if(sm)sm.textContent=n?n+' question'+(n>1?'s':''):'Pose la première question';
 }).catch(()=>{});
}

// ---------- Page d'accueil des questions ----------
export function mountHub(host,books){
 host.replaceChildren();host.classList.add('bq-hub');
 const byId=new Map(books.flatMap(b=>[[b.id,b],[b.faqId||b.id,b]]));
 const slot=document.getElementById('bq-hero-find');
 const search=faqSearch(books);
 if(slot)slot.append(search);
 const join=el('p','bq-q-muted','La FAQ se lit librement. Un compte gratuit suffit pour poser une question, répondre, commenter ou voter.');
 if(slot)slot.append(join);else host.append(join);
 // Par genre
 const byGenre=section('bq-bygenre','FAQ par genre','Les questions générales sur un genre ou un rayon : par où commencer, quoi lire ensuite…');
 const gl=el('div','bq-genre-links');
 for(const [g,[label]] of Object.entries(G())){if(g==='a-classer')continue;const a=el('a','bq-genre-link',label);a.href=faqHref('genre:'+g);gl.append(a);}
 byGenre.append(gl);
 const hot=section('bq-hot','Les questions du moment','Celles que le plus de lecteurs se posent.');
 const hotList=el('div','bq-hot-list');const status=el('div','bq-status');status.setAttribute('role','status');hot.append(status,hotList);
 const books3=section('bq-books3','Les livres dont on parle');
 const bGrid=el('div','bq-book-grid');books3.append(bGrid);books3.hidden=true;
 const open=section('bq-open','Sans réponse : aide un lecteur','Tu as lu le livre ? Ta réponse peut débloquer quelqu’un.');
 const openList=el('div','bq-hot-list');open.append(openList);open.hidden=true;
 const recentBooks=section('bq-shelf','FAQ des nouveaux livres','Retrouve les questions fréquentes des ouvrages récemment ajoutés.');const recentGrid=el('div','bq-book-grid');for(const book of books.filter(b=>b.faq?.length))recentGrid.append(bookCard(book));recentBooks.append(recentGrid);recentBooks.hidden=!recentGrid.childElementCount;
 const blocks=[recentBooks,hot,open,books3,byGenre];
 if(!slot){const f=section('bq-find','Trouve une FAQ');f.append(search);blocks.unshift(f);}
 host.append(...blocks);
 const renumber=()=>{let n=0;for(const b of blocks){if(b.hidden)continue;n++;const e=b.querySelector('.bq-block-n');if(e)e.textContent=n;}};renumber();
 getDocs(query(collection(db,'book_questions'),orderBy('likeCount','desc'),limit(200))).then(async snap=>{
  const items=snap.docs.map(d=>({id:d.id,...d.data()}));
  if(!items.length){status.append(emptyCard('Aucune question pour l’instant. Cherche un livre, un auteur ou un genre et pose la première !'));return;}
  for(const q of items.slice(0,8))hotList.append(mini(q,'♥ '+(q.likeCount||0)+' ont la même question'));
  const counts=new Map();for(const q of items)counts.set(q.bookId,(counts.get(q.bookId)||0)+1);
  const top=[...counts].filter(([id])=>byId.has(id)).sort((a,b)=>b[1]-a[1]).slice(0,6);
  for(const [id,n] of top){const b=byId.get(id);const c=bookCard(b);c.lastChild.textContent=n+' question'+(n>1?'s':'');bGrid.append(c);}
  books3.hidden=!top.length;
  const recent=[...items].sort(byRecent).slice(0,40);
  await Promise.all(recent.map(async q=>{q.answers=await answerCount(q.id);}));
  const unanswered=recent.filter(q=>!q.answers).slice(0,6);
  for(const q of unanswered)openList.append(mini(q,'Répondre →'));
  open.hidden=!unanswered.length;renumber();
 }).catch(e=>{status.append(emptyCard(friendly(e)));});
}

// ---------- Démarrage automatique ----------
function waitBooks(){
 if(Array.isArray(window.BouquinotePublicBooks))return Promise.resolve(window.BouquinotePublicBooks);
 return new Promise(resolve=>{let timer;const ready=()=>{clearTimeout(timer);window.removeEventListener('bouquinote:catalogue-ready',ready);resolve(window.BouquinotePublicBooks||[]);};window.addEventListener('bouquinote:catalogue-ready',ready,{once:true});timer=setTimeout(ready,30000);});
}
const pick=b=>({id:b.id,faqId:b.faqId,aliases:b.aliases||[],title:b.title,author:b.author||'',cover:b.cover||'',genre:b.genre||'',sub:b.sub,faq:b.faq||[]});
const visible=books=>books.filter(b=>!b.quentinOnly).map(pick);
const bookHost=document.getElementById('questions-livre');
if(bookHost){
 const id=new URLSearchParams(location.search).get('id');
 if(id)waitBooks().then(books=>{
  const s=subjectFromId(id,visible(books));
  if(s)mountTeaser(bookHost,s);
 });
}
const faqHost=document.getElementById('faq-livre');
if(faqHost){
 const id=new URLSearchParams(location.search).get('id');
 if(!id){faqHost.replaceChildren(el('p','bq-q-muted','Choisis un livre, un auteur ou un genre depuis la page Questions.'));}
 else waitBooks().then(books=>{
  const s=subjectFromId(id,visible(books));
  if(s)mountFaq(faqHost,s,books);
  else faqHost.replaceChildren(emptyCard(books.length?'Cette FAQ est introuvable.':'Le catalogue n’a pas pu être chargé. Actualise la page.',Object.assign(el('a','btn','Voir toutes les questions'),{href:'questions.html'})));
 });
}
const askHost=document.getElementById('poser-question');
if(askHost){
 const id=new URLSearchParams(location.search).get('id');
 waitBooks().then(books=>{const s=id&&subjectFromId(id,visible(books));
  if(s)mountAsk(askHost,s);else askHost.replaceChildren(emptyCard('Choisis d’abord un livre, un auteur ou un genre.',Object.assign(el('a','btn','Chercher une FAQ'),{href:'questions.html'})));});
}
const qHost=document.getElementById('question-fil');
if(qHost){
 const id=new URLSearchParams(location.search).get('q');
 if(!id)qHost.replaceChildren(emptyCard('Question introuvable.',Object.assign(el('a','btn','Voir les questions'),{href:'questions.html'})));
 else waitBooks().then(books=>mountQuestion(qHost,id,visible(books)));
}
const hubHost=document.getElementById('questions-hub');
if(hubHost)waitBooks().then(books=>mountHub(hubHost,visible(books)));
