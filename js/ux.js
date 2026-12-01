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
  const hints={'index.html':'Page d’accueil','genres.html':'Parcourir les livres par genre et sous-genre','questions.html':'Les questions des lecteurs sur les livres','lecture.html':'Ouvrir un livre et retrouver tes outils de lecture','mes-livres.html':'Rechercher un livre par titre, auteur ou thème','critiques.html':'Lire et écrire des critiques','demander-un-livre.html':'Suggérer un livre qui manque','mon-espace.html':'Tes surlignages, fiches, listes et ton compte'};
  document.querySelectorAll('.site-nav a').forEach(link=>{const key=(link.getAttribute('href')||'').split(/[?#]/)[0];if(hints[key]&&!link.title)link.title=hints[key];});
  const help=document.createElement('a');
  help.className='ux-help';help.href='ressources.html#tutoriels-du-site';
  help.innerHTML='<span aria-hidden="true">?</span><small>Aide</small>';
  help.setAttribute('aria-label','Besoin d’aide ? Voir les tutoriels');help.title='Besoin d’aide ? Voir les tutoriels';
  if(!/ressources\.html$/.test(location.pathname)&&window.self===window.top)document.body.append(help);
  const page=location.pathname.split('/').pop()||'index.html';
  const scan=()=>{
   document.querySelectorAll('.genre-book-count').forEach(markEmpty);
   quicknav();external(document);
  };
  scan();
  let pending=0;
  new MutationObserver(()=>{cancelAnimationFrame(pending);pending=requestAnimationFrame(scan);}).observe(document.body,{childList:true,subtree:true,characterData:true});
 });
})();

// Apparition douce des blocs au défilement (désactivée si l'utilisateur préfère moins d'animations).
(function(){
 if(window.self!==window.top||matchMedia('(prefers-reduced-motion: reduce)').matches||!('IntersectionObserver' in window))return;
 document.documentElement.classList.add('bq-reveal');
 const io=new IntersectionObserver(entries=>{for(const e of entries){if(e.isIntersecting){e.target.classList.add('bq-in');io.unobserve(e.target);}}},{rootMargin:'0px 0px -6% 0px',threshold:.06});
 const sel='.home-how,.home-row,.artist-cinema,.ell-cercle-mini,.home-about,.rayons-dans-images>li,.genre-plate,#books article,.resume>section,.resume-related li,.resume-books li,.guide-steps li';
 let queued=false;
 const scan=()=>{queued=false;let i=0;for(const el of document.querySelectorAll(sel)){if(el.hasAttribute('data-reveal'))continue;el.setAttribute('data-reveal','');el.style.setProperty('--bq-d',((i++)%6)*0.07+'s');io.observe(el);}};
 const start=()=>{scan();new MutationObserver(()=>{if(!queued){queued=true;requestAnimationFrame(scan);}}).observe(document.body,{childList:true,subtree:true});};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();

// Accueil : diaporama dans l'écran de la télé
(()=>{const box=document.querySelector('.bq-slides');if(!box)return;const imgs=[...box.querySelectorAll('img')];if(imgs.length<2||matchMedia('(prefers-reduced-motion: reduce)').matches)return;let i=0;box.classList.add('is-running');imgs[0].classList.add('is-on');setInterval(()=>{imgs[i].classList.remove('is-on');i=(i+1)%imgs.length;imgs[i].classList.add('is-on');},4000);})();
