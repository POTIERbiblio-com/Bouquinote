// Barre d'accès réservée au compte de Quentin.
// Elle n'apparaît que lorsque le compte connecté est celui de Quentin (adresse vérifiée).
// Les données elles-mêmes restent protégées côté serveur : cette barre ne fait qu'afficher les raccourcis.
import {onAccount,isQuentinAccount} from './request-service.js';

const links=[
  ['bibliotheque-privee.html','Ma bibliothèque privée','📚'],
  ['critiques-recentes.html','Toutes les critiques','✎'],
  ['moderation.html','Modération','✿'],
  ['import-prive.html','Livres prêts à ajouter','✦'],
  ['publier-livre.html?selection=privee','Ajouter un livre privé','＋']
];

function styles(){
  if(document.getElementById('quentin-nav-style'))return;
  const style=document.createElement('style');
  style.id='quentin-nav-style';
  style.textContent=`
  .quentin-nav{position:sticky;top:0;z-index:60;display:flex;flex-wrap:wrap;align-items:center;gap:.45rem;padding:.55rem .9rem;background:#5f2c4b;color:#fff;font:600 .9rem/1.2 inherit;box-shadow:0 2px 8px #3d173033}
  .quentin-nav strong{margin-right:.4rem;letter-spacing:.02em}
  .quentin-nav a{display:inline-flex;align-items:center;gap:.35rem;padding:.42rem .8rem;border-radius:2rem;background:#fff1f7;color:#5f2c4b;text-decoration:none}
  .quentin-nav a:hover,.quentin-nav a:focus-visible{background:#ffd9ea;outline:2px solid #fff;outline-offset:1px}
  .quentin-nav a[aria-current="page"]{background:#f4b3d1}
  @media(max-width:640px){.quentin-nav{font-size:.8rem}.quentin-nav strong{width:100%}}`;
  document.head.append(style);
}

function render(account){
  document.getElementById('quentin-nav')?.remove();
  if(!isQuentinAccount(account)||account.emailVerified!==true)return;
  styles();
  const bar=document.createElement('nav');
  bar.id='quentin-nav';
  bar.className='quentin-nav';
  bar.setAttribute('aria-label','Espace réservé à Quentin');
  const title=document.createElement('strong');
  title.textContent='✦ Espace Quentin';
  bar.append(title);
  const page=location.pathname.split('/').pop()||'index.html';
  for(const [href,label,icon] of links){
    const link=document.createElement('a');
    link.href=href;
    link.textContent=icon+' '+label;
    if(href.split('?')[0]===page)link.setAttribute('aria-current','page');
    bar.append(link);
  }
  const header=document.querySelector('.site-header');
  if(header)header.after(bar);
  else document.body.prepend(bar);
}

onAccount(render);
