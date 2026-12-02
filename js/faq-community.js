// FAQ communautaire : nouvelles discussions dans Supabase, anciens fils Firestore conservés.
import * as fs from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import {auth} from './request-service.js';
export const {getFirestore,collection,doc,serverTimestamp,runTransaction}=fs;
const endpoint='https://cezgcoaokwuobipwfffa.supabase.co/functions/v1/reader-faq';
export const isNewFaqId=id=>typeof id==='string'&&/^bq-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
const readActions=new Set(['list','subject-page','get','count']);
async function api(action,fields={}){
 const headers={'Content-Type':'application/json'};
 await auth.authStateReady();
 const account=auth.currentUser;
 if(account){
  try{const token=await account.getIdToken();if(auth.currentUser?.uid===account.uid)headers.Authorization='Bearer '+token;else if(!readActions.has(action))throw Error('Le compte a changé.');}
  catch(e){if(!readActions.has(action))throw e;}
 }
 if(!headers.Authorization&&!readActions.has(action))throw Object.assign(Error('Connecte-toi pour continuer.'),{code:'login'});
 const request=async()=>fetch(endpoint,{method:'POST',headers,body:JSON.stringify({action,...fields}),cache:'no-store'});
 let response=await request();
 if(response.status===401&&readActions.has(action)&&headers.Authorization){delete headers.Authorization;response=await request();}
 const data=await response.json();
 if(!response.ok)throw Object.assign(Error(data.error||'Service de discussion indisponible.'),{code:'faq-api-'+response.status,faqMessage:true});
 return data;
}
export const where=(...args)=>({kind:'where',args});
export const orderBy=(...args)=>({kind:'orderBy',args});
export const limit=(...args)=>({kind:'limit',args});
export const query=(ref,...filters)=>({ref,filters,bqQuery:true});
const unwrap=q=>q.bqQuery?q:{ref:q,filters:[]};
const native=q=>q.filters.length?fs.query(q.ref,...q.filters.map(f=>fs[f.kind](...f.args))):q.ref;
const segments=ref=>ref.path.split('/');
const timestamp=value=>({seconds:Math.floor(new Date(value).getTime()/1000),toDate:()=>new Date(value)});
const snapshot=item=>({id:item?.id||'',exists:()=>!!item,data:()=>item?{...item,createdAt:timestamp(item.createdAt)}:undefined});
function params(filters){
 const args={limit:200};
 for(const f of filters){if(f.kind==='where'&&f.args[0]==='bookId'&&f.args[1]==='==')args.bookId=f.args[2];else if(f.kind==='limit')args.limit=f.args[0];else if(f.kind==='orderBy'&&f.args[0]==='likeCount')args.order='likes';else if(f.kind==='where'&&f.args[0]==='isComment'&&f.args[1]==='=='&&f.args[2]===false)args.answersOnly=true;}
 return args;
}
const legacyBounded=promise=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Ancienne base indisponible')),2500);promise.then(v=>{clearTimeout(timer);resolve(v);},e=>{clearTimeout(timer);reject(e);});});
export async function getDocs(input){
 const q=unwrap(input),p=segments(q.ref),args=params(q.filters);
 if(p[0]!=='book_questions')return fs.getDocs(native(q));
 if(p.length===3&&p[2]==='answers'&&isNewFaqId(p[1])){
  const result=await api('list',{...args,parentId:p[1]});return {docs:result.items.map(snapshot)};
 }
 if(p.length!==1)return fs.getDocs(native(q));
 // Ne supprime et ne modifie aucun ancien fil. L'ancienne base reste consultée lorsqu'elle est accessible.
 const [fresh,old]=await Promise.allSettled([api('list',args),legacyBounded(fs.getDocs(native(q)))]);
 if(fresh.status==='rejected'&&old.status==='rejected')throw fresh.reason;
 const docs=[...(fresh.status==='fulfilled'?fresh.value.items.map(snapshot):[]),...(old.status==='fulfilled'?old.value.docs:[])];
 const unique=[...new Map(docs.map(d=>[d.id,d])).values()];
 unique.sort((a,b)=>{const x=a.data(),y=b.data();return (args.order==='likes'?(y.likeCount||0)-(x.likeCount||0):0)||(y.createdAt?.seconds||0)-(x.createdAt?.seconds||0);});
 return {docs:unique.slice(0,args.limit)};
}
const messageId=p=>p[2]==='answers'?p[3]:p[1];
export async function getDoc(ref){
 const p=segments(ref);
 if(p[0]!=='book_questions'||!isNewFaqId(p[1]))return fs.getDoc(ref);
 if(p.includes('likes')){
  if(p.at(-1)!==auth.currentUser?.uid)return {exists:()=>false};
  const r=await api('liked',{id:messageId(p)});return {exists:()=>r.liked};
 }
 const r=await api('get',{id:messageId(p)});return snapshot(r.item);
}
export async function addDoc(ref,data){
 const p=segments(ref);
 if(p[0]!=='book_questions')return fs.addDoc(ref,data);
 if(p.length===1)return api('create',{bookId:data.bookId,bookTitle:data.bookTitle,theme:data.theme,spoiler:data.spoiler,text:data.text});
 if(p.length===3&&p[2]==='answers'&&isNewFaqId(p[1]))return api('create',{parentId:p[1],text:data.text,isComment:data.isComment===true});
 return fs.addDoc(ref,data);
}
export async function deleteDoc(ref){
 const p=segments(ref);
 if(p[0]==='book_questions'&&isNewFaqId(p[1]))return api('delete',{id:messageId(p)});
 return fs.deleteDoc(ref);
}
export async function getCountFromServer(ref){
 const p=segments(ref);
 if(p[0]==='book_questions'&&p[2]==='answers'&&isNewFaqId(p[1])){const r=await api('count',{parentId:p[1]});return {data:()=>({count:r.count})};}
 return fs.getCountFromServer(ref);
}
export const faqToggle=path=>api('toggle',{id:messageId(path)});

export async function subjectPage(options){
 const {items,hasMore}=await api('subject-page',options);
 return {items:items.map(item=>snapshot(item).data()),hasMore};
}
export async function legacySubjectQuestions(db,bookId){
 const source=fs.query(fs.collection(db,'book_questions'),fs.where('bookId','==',bookId));
 const result=await legacyBounded(fs.getDocs(source));
 return result.docs.map(d=>({id:d.id,...d.data()}));
}
