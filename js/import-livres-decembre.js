import {watchAdministration} from './admin-session.js';
import {catalogueRules,uploadCataloguePdf} from './catalogue-access.js';
import {auth,requestService} from './request-service.js';

const byId=id=>document.getElementById(id);
const files=byId('attach-pdfs'), rights=byId('attach-rights'), submit=byId('attach-go');
const selection=byId('attach-selection'), rows=byId('attach-rows'), progress=byId('attach-progress');
const levels=['Gratuit','Découverte (jaune)','Passion (orange)'];
let account=null, busy=false, records=[];

function refresh(){
  files.disabled=busy;
  rights.disabled=busy;
  submit.disabled=busy||!account||!rights.checked||!records.some(record=>record.checkbox.checked&&!record.done);
}

watchAdministration({
  status:byId('attach-session'),
  onClosed(){account=null;byId('attach-batch').hidden=true;refresh();},
  onReady(user){account=user;byId('attach-batch').hidden=false;byId('attach-session').textContent='Compte administrateur vérifié.';refresh();}
});
rights.addEventListener('change',refresh);

async function getNotices(){
  const response=await fetch('livres/notices-20261130.json',{cache:'no-store'});
  if(!response.ok)throw Error('Le catalogue est indisponible.');
  const notices=await response.json();
  return new Map(notices.filter(book=>book.id.startsWith('dec2026-')&&book.pdfSha256).map(book=>[book.pdfSha256,book]));
}

async function hashPdf(file){
  if(await file.slice(0,5).text()!=='%PDF-')return '';
  const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}

function addRow(book,file){
  const checkbox=document.createElement('input');
  checkbox.type='checkbox';
  checkbox.checked=true;
  checkbox.addEventListener('change',refresh);
  const label=document.createElement('label');
  label.style.display='block';
  const state=document.createElement('small');
  state.style.display='block';
  label.append(checkbox,' '+book.title+' · '+levels[book.plannedAccessLevel]+(book.pdfExcerpt?' · Extrait PDF':'') ,state);
  rows.append(label);
  records.push({book,file,checkbox,state,done:false,id:'notices-'+book.id});
}

files.addEventListener('change',async()=>{
  records=[];
  rows.replaceChildren();
  progress.textContent='';
  if(!files.files.length){selection.textContent='';refresh();return;}
  busy=true;
  refresh();
  selection.textContent='Identification des PDF…';
  try{
    const notices=await getNotices(), unmatched=[], seen=new Set();
    for(const file of files.files){
      const book=notices.get(await hashPdf(file));
      if(!book){unmatched.push(file.name);continue;}
      if(seen.has(book.id))continue;
      seen.add(book.id);
      addRow(book,file);
    }
    selection.textContent=records.length+' PDF reconnus.'+(unmatched.length?' Fichiers ignorés : '+unmatched.join(', ')+'.':'');
  }catch(error){selection.textContent=error.message;}
  finally{busy=false;refresh();}
});

function showAttached(record){
  record.done=true;
  record.checkbox.disabled=true;
  const link=document.createElement('a');
  link.href='livre.html?id='+encodeURIComponent(record.id);
  link.textContent='Voir la fiche';
  record.state.replaceChildren('PDF rattaché · ',link);
}

submit.addEventListener('click',async()=>{
  if(submit.disabled)return;
  const user=account;
  let attached=0, failed=0;
  busy=true;
  refresh();
  try{
    const [rules,{files:stored}]=await Promise.all([
      catalogueRules(),
      requestService('catalogue-private-index',{},user)
    ]);
    const active=new Set(stored.filter(file=>file.rights_attested).map(file=>file.book_id));
    for(const record of records.filter(item=>item.checkbox.checked&&!item.done)){
      if(auth.currentUser?.uid!==user.uid)throw Error('Le compte a changé.');
      try{
        const rule=rules.get(record.id);
        if(rule?.deleted||rule?.hidden)throw Error('Cette fiche est masquée ou retirée.');
        if(!active.has(record.id)){
          record.state.textContent='Transfert sécurisé du PDF…';
          await uploadCataloguePdf(record.id,record.file,user);
        }
        if(!rule||Number(rule.access_level)!==record.book.plannedAccessLevel){
          record.state.textContent='Activation de la lecture…';
          await requestService('catalogue-moderate',{bookId:record.id,level:record.book.plannedAccessLevel,hidden:false,deleted:false},user);
        }
        showAttached(record);
        attached++;
      }catch(error){
        failed++;
        record.state.textContent='Échec · '+error.message;
      }
      progress.textContent=attached+' PDF rattachés · '+failed+' en échec.';
    }
  }catch(error){progress.textContent=error.message;}
  finally{busy=false;refresh();}
});
