// Carnet de modération : réservé au compte de Quentin.
// La page ne fait qu'afficher : chaque lecture et chaque suppression est revérifiée
// par la fonction Edge community-moderation (jeton Firebase + adresse vérifiée).
import {auth,onAccount,isQuentinAccount} from './request-service.js';

const endpoint='https://cezgcoaokwuobipwfffa.supabase.co/functions/v1/community-moderation';
const $=id=>document.getElementById(id);
const dates=new Intl.DateTimeFormat('fr-FR',{dateStyle:'medium',timeStyle:'short'});
const numbers=new Intl.NumberFormat('fr-FR');
const LABELS={review:'Critique','review-comment':'Commentaire de critique',question:'Question',answer:'Réponse','faq-comment':'Commentaire de question'};
let account=null,next=null,loading=false;
// Les critiques visent parfois des fiches du catalogue statique (ids liv0001…) : on y retrouve le titre.
const titles=fetch('catalogue-documente.json').then(r=>r.ok?r.json():[]).then(list=>new Map(list.map(b=>[b.id,b.title]))).catch(()=>new Map());

async function call(action,fields={}){
  const token=await account.getIdToken();
  const response=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action,...fields})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(data.error||'Service temporairement indisponible.');
  return data;
}

function el(tag,className,text){
  const node=document.createElement(tag);
  if(className)node.className=className;
  if(text!==undefined)node.textContent=text;
  return node;
}

function bookLink(item){
  const link=el('a','mod-book',item.book_title||'Voir le livre');
  if(!item.book_title)void titles.then(map=>{if(map.has(item.book_id))link.textContent=map.get(item.book_id);});
  link.href='livre.html?id='+encodeURIComponent(item.book_id||'');
  return link;
}

function stat(value,label){
  const box=el('div','mod-stat');
  box.append(el('strong','',value===null||value===undefined?'—':numbers.format(value)),el('span','',label));
  return box;
}

async function overview(){
  const data=await call('overview');
  const t=data.totals;
  $('mod-stats').replaceChildren(
    stat(t.reviews,'critiques'),stat(data.averageRating,'note moyenne / 5'),stat(t.reviewComments,'commentaires de critiques'),
    stat(t.questions,'questions'),stat(t.answers,'réponses'),stat(t.unanswered,'questions sans réponse'),
    stat(t.reviewLikes+t.faqLikes,'j’aime'));
  const w=data.week;
  $('mod-week').textContent='Ces 7 derniers jours : '+[[w.reviews,'critique'],[w.reviewComments,'commentaire'],[w.questions,'question'],[w.replies,'réponse']]
    .map(([n,word])=>numbers.format(n)+' '+word+(n>1?'s':'')).join(' · ')+'.';
  const line=(q,extra)=>{
    const li=el('li');
    li.append(el('q','',q.body),el('br'),el('small','',(q.author_name||'Lecteur')+' · '),bookLink(q),el('small','',' · '+extra));
    return li;
  };
  $('mod-top-list').replaceChildren(...(data.topQuestions.length?data.topQuestions.map(q=>line(q,numbers.format(q.like_count)+' j’aime')):[el('li','mod-empty','Aucune question pour le moment.')]));
  $('mod-unanswered').replaceChildren(...(data.unanswered.length?data.unanswered.map(q=>line(q,'posée le '+dates.format(new Date(q.created_at)))):[el('li','mod-empty','Toutes les questions ont une réponse ✿')]));
}

function card(item){
  const article=el('article','mod-item mod-'+item.kind);
  const head=el('p','mod-meta');
  head.append(el('span','mod-badge',LABELS[item.kind]||item.kind),' ',el('strong','',item.author||'Lecteur'),' · ',bookLink(item),' · '+dates.format(new Date(item.date)));
  if(item.rating!==undefined&&item.rating!==null)head.append(' · '+'★'.repeat(Math.round(item.rating))+'☆'.repeat(5-Math.round(item.rating)));
  if(item.likes)head.append(' · '+numbers.format(item.likes)+' j’aime');
  if(item.spoiler)head.append(el('span','mod-spoiler',' Divulgâcheur'));
  const text=el('p','mod-text',item.text);
  const remove=el('button','btn secondary mod-delete','Supprimer');
  remove.type='button';
  remove.onclick=async()=>{
    const extra=item.kind==='question'?' Les réponses et les commentaires liés seront aussi supprimés.':item.kind==='review'?' Les commentaires et j’aime liés seront aussi supprimés.':'';
    if(!confirm('Supprimer définitivement cet élément ?'+extra))return;
    remove.disabled=true;
    try{
      await call('delete',{kind:item.kind,id:item.id});
      article.remove();
      $('mod-feed-status').textContent=LABELS[item.kind]+' supprimée.';
      void overview().catch(()=>{});
    }catch(err){remove.disabled=false;$('mod-feed-status').textContent=err.message;}
  };
  article.append(head,text,remove);
  return article;
}

async function feed(reset){
  if(loading)return;
  loading=true;
  const form=$('mod-filters').elements;
  if(reset){next=null;$('mod-feed').replaceChildren();}
  $('mod-feed-status').textContent='Chargement…';
  try{
    const data=await call('feed',{kind:form.kind.value,search:form.search.value,before:next||undefined});
    $('mod-feed').append(...data.items.map(card));
    next=data.next;
    $('mod-more').hidden=!next;
    $('mod-feed-status').textContent=$('mod-feed').childElementCount?'':'Rien à afficher pour ce filtre.';
  }catch(err){$('mod-feed-status').textContent=err.message;}
  finally{loading=false;}
}

$('mod-filters').onsubmit=event=>{event.preventDefault();void feed(true);};
$('mod-filters').elements.kind.onchange=()=>void feed(true);
$('mod-more').onclick=()=>void feed(false);

onAccount(async current=>{
  account=current;
  $('moderation').hidden=true;
  if(!current){$('moderation-status').innerHTML='Connecte-toi depuis <a href="mon-espace.html">Mon espace</a> pour ouvrir cette page.';return;}
  if(!isQuentinAccount(current)||!current.emailVerified){$('moderation-status').textContent='Cette page est réservée à l’administrateur de Bouquinote.';return;}
  try{
    await overview();
    $('moderation-status').textContent='';
    $('moderation').hidden=false;
    await feed(true);
  }catch(err){$('moderation-status').textContent=err.message;}
});
void auth;
