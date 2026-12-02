import {hasQuentinAccess,isQuentinAccount,onAccount} from './request-service.js';

const workspace=document.getElementById('quentin-workspace');
const inbox=document.getElementById('review-inbox');
const footerTemplate=document.getElementById('quentin-footer');
let footer;
let generation=0;
let unread=0;

document.addEventListener('ell-review-count',({detail})=>{
  unread=Number(detail)||0;
  const count=workspace.querySelector('[data-unread]');
  if(count)count.textContent=unread?' ('+unread+')':'';
});

async function renderWorkspace(account){
  const request=++generation;
  workspace.hidden=true;
  workspace.replaceChildren();
  inbox.hidden=true;
  document.getElementById('recent-reviews-list').replaceChildren();
  footer?.remove();
  footer=null;
  if(!isQuentinAccount(account))return;
  if(account.emailVerified)showShortcuts();
  try{
    const quentin=await hasQuentinAccess(account);
    if(request!==generation)return;
    if(!quentin)throw Error('Compte non confirmé.');
    if(workspace.hidden)showShortcuts();
    inbox.hidden=false;
    if(!document.querySelector('script[data-quentin-catalogue]')){
      const catalogue=document.createElement('script');
      catalogue.dataset.quentinCatalogue='';
      catalogue.src='js/app.js?v=cadenas-20261130';
      catalogue.onerror=()=>{
        catalogue.remove();
        if(request!==generation)return;
        const status=document.createElement('p');
        status.setAttribute('role','status');
        status.textContent='Impossible de charger les critiques. Recharge la page pour réessayer.';
        workspace.append(status);
      };
      document.body.append(catalogue);
    }
    footer=footerTemplate.content.firstElementChild.cloneNode(true);
    footerTemplate.after(footer);
  }catch(error){
    if(request!==generation)return;
    const status=document.createElement('p');
    status.setAttribute('role','status');
    status.textContent=account.emailVerified?'Accès Quentin indisponible. Recharge la page pour réessayer.':'Vérifie ton adresse e-mail, puis reconnecte-toi pour ouvrir ton espace.';
    workspace.append(status);
    const retry=document.createElement('button');
    retry.type='button';
    retry.className='btn secondary';
    retry.textContent='Revérifier mon accès';
    retry.addEventListener('click',()=>void renderWorkspace(account));
    workspace.append(retry);
    workspace.hidden=false;
  }
}
function showShortcuts(){
  const heading=document.createElement('h2');
  heading.textContent='Espace Quentin';
  const navigation=document.createElement('nav');
  navigation.className='banner-actions';
  navigation.setAttribute('aria-label','Espace Quentin');
  const library=document.createElement('a');
  library.className='btn';
  library.href='bibliotheque-privee.html';
  library.textContent='Ma bibliothèque privée';
  const reviews=document.createElement('a');
  reviews.className='btn secondary';
  reviews.href='critiques-recentes.html';
  reviews.textContent='Toutes les critiques';
  const count=document.createElement('span');
  count.dataset.unread='';
  count.textContent=unread?' ('+unread+')':'';
  reviews.append(count);
  const addBook=document.createElement('a');
  addBook.className='btn secondary';
  addBook.href='publier-livre.html?selection=privee';
  addBook.textContent='Ajouter un livre privé';
  const ready=document.createElement('a');
  ready.className='btn secondary';
  ready.href='import-prive.html';
  ready.textContent='Livres prêts à ajouter';
  navigation.append(library,reviews,addBook,ready);
  workspace.append(heading,navigation);
  workspace.hidden=false;
}
onAccount(renderWorkspace);
