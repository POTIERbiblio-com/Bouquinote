// FAQ des lecteurs : une page par livre (faq-livre.html?id=…), un aperçu sur la fiche,
// et une page d'accueil (questions.html). Les questions les plus demandées remontent.
// Nouvelles discussions enregistrées dans la base sécurisée Supabase. Anciennes discussions Firestore conservées.
import {getApps} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {getFirestore,collection,query,where,orderBy,limit,getDocs,getDoc,addDoc,doc,deleteDoc,runTransaction,serverTimestamp,getCountFromServer,isNewFaqId,faqToggle,subjectPage,legacySubjectQuestions} from './faq-community.js?v=3';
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


const byTop=(a,b)=>(b.likeCount||0)-(a.likeCount||0)||(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0);
const byRecent=(a,b)=>(b.createdAt?.seconds||9e9)-(a.createdAt?.seconds||9e9);
function section(cls,title,sub){const s=el('section','bq-block '+cls);const h=el('h2','bq-block-title');h.append(el('span','bq-block-n',''),el('span','',title));s.append(h);if(sub)s.append(el('p','bq-block-sub',sub));return s;}
function emptyCard(text,cta){const d=el('div','bq-empty');d.append(el('p','',text));if(cta)d.append(cta);
 return d;}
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
 foot.append(likeButton(['book_questions',q.id],q.likeCount||0,count=>{q.likeCount=count;onVote?.();},'question'),el('span','bq-qlink-n',n===null?'':n?n+' contribution'+(n>1?'s':''):'Sans réponse'));
 c.append(head,h,authorLine(q),foot);
 return c;
}
const FAQ_VIEWS={
 lecteurs:'Questions des lecteurs',
 frequentes:'Questions fréquentes',
 essentiel:'L’essentiel',
 pistes:'Pistes de discussion',
 livres:'Livres associés',
 archives:'Archives des lecteurs'
};
const FAQ_LEGACY_VIEWS={
 '#faq-toutes':'lecteurs','#faq-editorial':'frequentes','#faq-essentiel':'essentiel',
 '#faq-pistes':'pistes','#faq-livres':'livres','#faq-shelf':'livres'
};
const faqPageHref=(id,view)=>faqHref(id)+(view?'&vue='+encodeURIComponent(view):'');
function faqLink(text,href,style=''){
 const a=el('a',style,text);
 a.href=href;
 return a;
}

export function mountFaq(host,s){
 const queryString=new URLSearchParams(location.search);
 const requested=queryString.get('vue')||FAQ_LEGACY_VIEWS[location.hash];
 const view=Object.hasOwn(FAQ_VIEWS,requested)?requested:'';
 const title=FAQ_VIEWS[view]||KIND[s.kind];
 host.replaceChildren();
 host.classList.add('bq-faq-pages');
 document.title=title+' · '+s.title+' · Bouquinote';
 const crumb=document.querySelector('.crumb [aria-current]');
 if(crumb)crumb.textContent=title;
 const header=el('header','bq-faq-page-header');
 const text=el('div','');
 text.append(el('h1','',view?title:s.title),el('p','',view?s.title:s.author||title));
 if(s.kind==='livre'&&s.cover){
  const img=el('img');img.src=s.cover;img.alt='';
  header.append(img);
 }
 header.append(text);
 host.append(header);

 const [bookLabel,bookUrl]=backLink(s);
 const nav=el('nav','bq-faq-page-nav');
 nav.setAttribute('aria-label','Navigation dans la FAQ');
 nav.append(faqLink(bookLabel,bookUrl));
 if(view)nav.append(faqLink('Accueil de la FAQ',faqPageHref(s.id)));
 const mainLink=view==='lecteurs'?null:faqLink('Questions des lecteurs',faqPageHref(s.id,'lecteurs'));
 if(view&&mainLink)nav.append(mainLink);
 if(view)nav.append(faqLink('Poser une question',askHref(s.id),'btn'));
 host.append(nav);

 if(!view){
  const menu=el('nav','bq-faq-page-menu');
  menu.setAttribute('aria-label','Pages de la FAQ');
  menu.append(faqLink(FAQ_VIEWS.lecteurs,faqPageHref(s.id,'lecteurs')));
  if(s.faq?.length)menu.append(faqLink(FAQ_VIEWS.frequentes,faqPageHref(s.id,'frequentes')));
  menu.append(faqLink(FAQ_VIEWS.essentiel,faqPageHref(s.id,'essentiel')),
   faqLink(FAQ_VIEWS.pistes,faqPageHref(s.id,'pistes')),faqLink('Poser une question',askHref(s.id)));
  if(s.kind!=='livre'&&s.books?.length)menu.append(faqLink(FAQ_VIEWS.livres,faqPageHref(s.id,'livres')));
  if(s.author)menu.append(faqLink('FAQ de l’auteur',faqHref('auteur:'+s.author)));
  if(s.kind==='livre'&&rayonLabel(s.genre,s.sub))menu.append(faqLink('FAQ du rayon',faqHref('rayon:'+s.genre+':'+s.sub)));
  if(s.kind==='rayon')menu.append(faqLink('FAQ du genre',faqHref('genre:'+s.genre)));
  if(s.kind==='genre')for(const [index,rayon] of (G()[s.genre]?.[1]||[]).entries())menu.append(faqLink(rayon,faqHref('rayon:'+s.genre+':'+index)));
  host.append(menu);
  exposeArchives(s,menu);
  return;
 }

 const body=el('section','bq-faq-page-content');
 body.setAttribute('aria-label',title);
 host.append(body);
 if(view==='lecteurs'||view==='essentiel'||view==='archives'){
  mountSubjectList(body,s,view,queryString);
  if(view==='lecteurs')exposeArchives(s,nav);
 }else if(view==='frequentes'){
  const list=el('div','bq-faq-list');
  for(const item of s.faq||[]){
   const d=el('details','bq-faq-item');
   d.append(el('summary','bq-faq-q',item.question),el('p','bq-faq-a-text',item.answer));list.append(d);
  }
  body.append(list.childElementCount?list:emptyCard('Aucune question fréquente pour le moment.'));
 }else if(view==='pistes'){
  const list=el('div','bq-pistes-grid');
  for(const [theme,question] of prompts(s)){
   const item=el('article','bq-piste');
   item.append(el('span','bq-theme',THEMES[theme]),el('p','bq-piste-text',question),faqLink('Poser cette question',askHref(s.id,theme,question),'bq-piste-go'));
   list.append(item);
  }
  body.append(list);
 }else{
  const list=el('div','bq-book-grid');
  for(const book of s.books||[])list.append(bookCard(book));
  body.append(list);
 }
}

const archivedQuestions=new Map();
function readArchives(s){
 if(!archivedQuestions.has(s.id))archivedQuestions.set(s.id,legacySubjectQuestions(db,s.id));
 return archivedQuestions.get(s.id);
}
function exposeArchives(s,nav){
 readArchives(s).then(questions=>{
  if(questions.length)nav.append(faqLink(FAQ_VIEWS.archives,faqPageHref(s.id,'archives')));
 }).catch(()=>{});
}

function mountSubjectList(host,s,view,queryString){
 const archives=view==='archives',essential=view==='essentiel',pageSize=20;
 const form=el('form','bq-faq-search');
 form.setAttribute('role','search');
 const search=el('input');search.type='search';search.maxLength=100;search.value=(queryString.get('q')||'').slice(0,100);
 const theme=el('select');theme.append(new Option('Tous les thèmes',''),...Object.entries(THEMES).map(([v,label])=>new Option(label,v)));
 theme.value=Object.hasOwn(THEMES,queryString.get('theme'))?queryString.get('theme'):'';
 const sort=el('select');sort.append(new Option('Les plus demandées','top'),new Option('Les plus récentes','recent'),new Option('Sans contribution','open'));
 sort.value=['recent','open'].includes(queryString.get('tri'))?queryString.get('tri'):'top';
 const label=(title,input)=>{const l=el('label','',title);l.append(input);return l;};
 if(!essential)form.append(label('Rechercher une question',search),label('Thème',theme),label('Trier',sort));

 const status=el('p','bq-faq-result');status.setAttribute('role','status');
 const list=el('div','bq-qlink-list bq-faq-compact');
 const pagination=el('nav','bq-faq-pagination');pagination.setAttribute('aria-label','Pages de questions');
 const previous=el('button','btn secondary','Précédente'),next=el('button','btn secondary','Suivante');
 const pageLabel=el('span');previous.type=next.type='button';
 pagination.append(previous,pageLabel,next);pagination.hidden=true;
 if(!essential)host.append(form);
 host.append(status,list,pagination);
 let page=Math.max(1,Math.min(100000,Number.parseInt(queryString.get('page'),10)||1));
 let timer,request=0;

 function savePosition(){
  const url=new URL(location.href);
  for(const [key,value] of [['q',search.value.trim()],['theme',theme.value],['tri',sort.value==='top'?'':sort.value],['page',page===1?'':String(page)]]){
   if(value)url.searchParams.set(key,value);else url.searchParams.delete(key);
  }
  history.replaceState(history.state,'',url);
 }

 async function load({focusResults=false}={}){
  const current=++request;
  const filter=essential?'answered':sort.value==='open'?'open':'';
  const options={bookId:s.id,search:search.value.trim(),theme:theme.value,order:sort.value==='recent'&&!essential?'recent':'likes',filter,page};
  previous.disabled=next.disabled=true;
  list.setAttribute('aria-busy','true');
  status.textContent='Chargement des questions…';
  let items,hasMore;
  try{
   if(archives){
    let matches=(await readArchives(s)).filter(q=>(!options.theme||q.theme===options.theme)&&(!options.search||norm(q.text+' '+(q.authorName||'')).includes(norm(options.search))));
    if(filter==='open'){
     const counts=await Promise.all(matches.map(q=>answerCount(q.id)));
     matches=matches.filter((_,index)=>!counts[index]);
    }
    matches.sort(options.order==='recent'?byRecent:byTop);
    items=matches.slice((page-1)*pageSize,page*pageSize);hasMore=matches.length>page*pageSize;
   }else ({items,hasMore}=await subjectPage(options));
   if(current!==request)return;
   if(!items.length&&page>1){page=1;savePosition();return load({focusResults});}
   list.replaceChildren();
   if(!items.length){
    status.textContent=essential?'Aucune réponse à mettre en avant pour le moment.':options.search||options.theme||filter?'Aucune question ne correspond.':'Aucune question pour le moment.';
   }else{
    status.textContent=page===1&&!hasMore?items.length+' question'+(items.length>1?'s':''):'Page '+page+' · '+items.length+' résultats';
    const rows=new Map();
    function rerank(){
     if(options.order==='recent')return;
     const focused=document.activeElement;
     const restore=list.contains(focused);
     list.append(...items.sort(byTop).map(q=>rows.get(q.id)));
     if(restore)focused.focus({preventScroll:true});
    }
    for(const q of items){
     const card=questionLink(q,{onVote:rerank});
     if(essential){
      const detail=el('details','bq-faq-best-preview');detail.append(el('summary','','Lire la réponse la plus utile'));
      detail.addEventListener('toggle',async()=>{
       if(!detail.open||detail.childElementCount>1)return;
       const answer=el('p','bq-answer-text','Chargement…');detail.append(answer);
       const best=await bestAnswer(q.id);
       answer.textContent=best?.text||'Cette réponse est indisponible.';
      });
      card.append(detail);
     }
     rows.set(q.id,card);
     list.append(card);
    }
   }
   pageLabel.textContent='Page '+page;
   pagination.hidden=page===1&&!hasMore;
   previous.disabled=page===1;next.disabled=!hasMore;
   if(focusResults){status.tabIndex=-1;status.focus({preventScroll:true});status.scrollIntoView({block:'nearest'});}
  }catch(error){
   if(current!==request)return;
   list.replaceChildren();pagination.hidden=true;
   status.textContent=friendly(error);
   const retry=el('button','btn secondary','Réessayer');retry.type='button';retry.onclick=()=>load();list.append(retry);
  }finally{if(current===request)list.setAttribute('aria-busy','false');}
 }

 const filter=()=>{clearTimeout(timer);page=1;savePosition();load();};
 form.onsubmit=event=>{event.preventDefault();filter();};
 search.oninput=()=>{clearTimeout(timer);timer=setTimeout(filter,220);};
 theme.onchange=sort.onchange=filter;
 previous.onclick=()=>{clearTimeout(timer);page--;savePosition();load({focusResults:true});};
 next.onclick=()=>{clearTimeout(timer);page++;savePosition();load({focusResults:true});};
 load();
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
 const back=el('a','bq-back','← '+KIND[s.kind]+' · '+s.title);back.href=faqPageHref(s.id,'lecteurs');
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
 const all=el('a','btn secondary','Voir les questions des lecteurs');all.href=faqPageHref(s.id,'lecteurs');more.append(all);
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
 const links=el('nav','bq-teaser-more');links.setAttribute('aria-label','Pages de la FAQ du livre');
 links.append(faqLink('Questions des lecteurs',faqPageHref(book.id,'lecteurs')));
 if(book.faq?.length)links.append(faqLink('Questions fréquentes',faqPageHref(book.id,'frequentes')));
 links.append(faqLink('Pistes de discussion',faqPageHref(book.id,'pistes')),faqLink('Poser une question',askHref(book.id)));
 txt.append(el('p','bq-banner-label','FAQ du livre'),line,top,btn,links,more);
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
  if(s)mountFaq(faqHost,s);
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
