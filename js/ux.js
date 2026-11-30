// Confort de navigation : raccourcis, haut de page, sommaire des fiches, rayons vides.
(()=>{
 const ready=fn=>document.readyState==='loading'?document.addEventListener('DOMContentLoaded',fn):fn();
 ready(()=>{
  // 1. Bouton « Haut de page » sur les pages longues
  const top=document.createElement('button');
  top.type='button';top.className='ux-top';top.textContent='↑';
  top.setAttribute('aria-label','Revenir en haut de la page');top.title='Haut de page';
  top.onclick=()=>{window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});document.querySelector('.skip-link,h1')?.focus?.({preventScroll:true});};
  document.body.append(top);
  const toggle=()=>top.classList.toggle('is-visible',scrollY>900);
  addEventListener('scroll',toggle,{passive:true});toggle();

  // 2. Menu : la page en cours reste visible sur téléphone
  const current=document.querySelector('.site-nav [aria-current="page"], .site-nav a.active, .site-nav a.is-active');
  if(current&&innerWidth<=700)current.scrollIntoView({block:'nearest',inline:'center'});

  // 3. Touche « / » : aller directement à la recherche
  addEventListener('keydown',event=>{
   if(event.key!=='/'||event.ctrlKey||event.metaKey||event.altKey)return;
   const tag=(event.target.tagName||'').toLowerCase();
   if(['input','textarea','select'].includes(tag)||event.target.isContentEditable)return;
   event.preventDefault();
   const search=document.getElementById('search');
   if(search){search.focus();search.select?.();}
   else location.href='mes-livres.html#search';
  });

  // 4. Liens externes des fiches : ouverture dans un nouvel onglet
  const external=root=>root.querySelectorAll?.('.book-guides a[href^="http"], .reader-reception a[href^="http"]').forEach(link=>{
   if(link.host===location.host)return;
   link.target='_blank';link.rel='noopener noreferrer';
  });

  // 5. Rayons sans livre : badge « Bientôt »
  const markEmpty=badge=>{
   if(!badge.classList.contains('genre-book-count'))return;
   const label=badge.textContent.trim();
   const empty=/^0 livre/.test(label)||label==='Bientôt';
   badge.classList.toggle('ux-empty',empty);
   badge.closest('a')?.classList.toggle('ux-empty-shelf',empty);
   const item=badge.closest('li')||badge.closest('a');
   if(item&&item.style.order!==(empty?'99':''))item.style.order=empty?'99':'';
   if(empty&&badge.textContent!=='Bientôt')badge.textContent='Bientôt';
  };

  // 6. Sommaire rapide sur la fiche d'un livre
  const quicknav=()=>{
   const dossier=document.querySelector('.book-dossier');
   if(!dossier||dossier.querySelector('.ux-quicknav'))return;
   const targets=[
    ['.book-passport','Carte d’identité'],
    ['.book-guide-overview','Résumé'],
    ['.book-guide-chapters','Chapitres'],
    ['.book-guides:not(:has(details))','Critiques externes'],
    ['#critiques-du-livre','Avis des lecteurs']
   ].map(([selector,label])=>[dossier.querySelector(selector),label]).filter(([node])=>node);
   if(targets.length<2)return;
   const nav=document.createElement('nav');
   nav.className='ux-quicknav';nav.setAttribute('aria-label','Sommaire de la fiche');
   const title=document.createElement('strong');title.textContent='Aller à :';nav.append(title);
   targets.forEach(([node,label],index)=>{
    if(!node.id)node.id='fiche-'+index;
    const link=document.createElement('a');link.href='#'+node.id;link.textContent=label;
    link.onclick=event=>{
     event.preventDefault();
     if(node.tagName==='DETAILS')node.open=true;
     node.scrollIntoView({behavior:'smooth',block:'start'});
     history.replaceState(null,'','#'+node.id);
    };
    nav.append(link);
   });
   const opening=dossier.querySelector('.album-opening');
   (opening||dossier.firstElementChild).after(nav);
  };


  // 7. Repères pour les nouveaux visiteurs
  const hints={'index.html':'Page d’accueil','genres.html':'Parcourir les livres par genre et sous-genre','lecture.html':'Ouvrir un livre et retrouver tes outils de lecture','mes-livres.html':'Rechercher un livre par titre, auteur ou thème','critiques.html':'Lire et écrire des critiques','demander-un-livre.html':'Suggérer un livre qui manque','mon-espace.html':'Tes surlignages, fiches, listes et ton compte'};
  document.querySelectorAll('.site-nav a').forEach(link=>{const key=(link.getAttribute('href')||'').split(/[?#]/)[0];if(hints[key]&&!link.title)link.title=hints[key];});
  const help=document.createElement('a');
  help.className='ux-help';help.href='ressources.html#tutoriels-du-site';
  help.innerHTML='<span aria-hidden="true">?</span><small>Aide</small>';
  help.setAttribute('aria-label','Besoin d’aide ? Voir les tutoriels');help.title='Besoin d’aide ? Voir les tutoriels';
  if(!/ressources\.html$/.test(location.pathname))document.body.append(help);
  const page=location.pathname.split('/').pop()||'index.html';
  let seen=false;try{seen=localStorage.getItem('ell_bienvenue_vue')==='1';}catch{}
  if(page==='index.html'&&!seen){
   const hero=document.querySelector('.cover-affiche')||document.querySelector('main section, .site-main section');
   if(hero){
    const card=document.createElement('section');
    card.className='ux-welcome';card.setAttribute('aria-labelledby','ux-welcome-title');
    card.innerHTML='<button type="button" class="ux-welcome-close" aria-label="Fermer ce guide">✕</button>'
     +'<div class="ux-welcome-head"><span class="ux-welcome-sticker">✦ Première visite</span><h2 id="ux-welcome-title">Ton carnet de route</h2><p>Trois gestes pour commencer à lire entre les lignes.</p></div>'
     +'<ol class="ux-welcome-steps">'
     +'<li><a href="genres.html"><span class="ux-tape"></span><img src="images/carnet-illustre/loupe.jpg" alt="" loading="lazy" decoding="async"><b>1</b><strong>Trouve un livre</strong><span>Parcours les genres ou cherche un titre.</span></a></li>'
     +'<li><a href="mes-livres.html"><span class="ux-tape"></span><img src="images/carnet-illustre/lecture-rose.jpg" alt="" loading="lazy" decoding="async"><b>2</b><strong>Lis-le ici</strong><span>En plein écran : surligne et annote.</span></a></li>'
     +'<li><a href="mon-espace.html"><span class="ux-tape"></span><img src="images/atelier/carnets-et-monde.jpg" alt="" loading="lazy" decoding="async"><b>3</b><strong>Garde tout</strong><span>Tes notes t’attendent dans Mon espace.</span></a></li>'
     +'</ol>'
     +'<div class="ux-welcome-actions"><a class="btn" href="genres.html">Commencer par les genres</a><a class="ux-welcome-link" href="ressources.html#tutoriels-du-site">▶ Voir un tutoriel de 30 s</a></div>'
     +'<img class="ux-welcome-deco ux-deco-1" src="images/carnet-illustre/sticker-etoile.svg" alt=""><img class="ux-welcome-deco ux-deco-2" src="images/carnet-illustre/sticker-coeur.svg" alt="">';
    card.querySelector('.ux-welcome-close').onclick=()=>{try{localStorage.setItem('ell_bienvenue_vue','1');}catch{}card.remove();};
    card.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>{try{localStorage.setItem('ell_bienvenue_vue','1');}catch{}}));
    hero.after(card);
   }
  }

  const scan=()=>{
   document.querySelectorAll('.genre-book-count').forEach(markEmpty);
   quicknav();external(document);
  };
  scan();
  let pending=0;
  new MutationObserver(()=>{cancelAnimationFrame(pending);pending=requestAnimationFrame(scan);}).observe(document.body,{childList:true,subtree:true,characterData:true});
 });
})();
