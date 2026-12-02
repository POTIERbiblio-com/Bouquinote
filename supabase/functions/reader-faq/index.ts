import {createRemoteJWKSet,jwtVerify} from 'https://esm.sh/jose@5.9.6';
import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.49.4';
const jwks=createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type,apikey','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:cors});
const themes=new Set(['comprendre','personnages','idees','fin','style','pratique','contexte','conseils']);
const validId=(v:unknown):v is string=>typeof v==='string'&&/^bq-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
const clean=(v:unknown,max:number)=>typeof v==='string'?v.trim().slice(0,max):'';
const validSubject=(v:unknown):v is string=>typeof v==='string'&&v.length>=1&&v.length<=200&&!/[\x00-\x1f\x7f]/.test(v);
Deno.serve(async(req)=>{
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method!=='GET'&&req.method!=='POST')return json({error:'Méthode non autorisée'},405);
 try{
  const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
  if(req.method==='GET'){
   const {error}=await db.from('bouquinote_faq_visible').select('id',{head:true,count:'exact'}).limit(1);
   return error?json({status:'unavailable'},503):json({status:'ok',service:'reader-faq'});
  }
  const raw=await req.text();if(raw.length>16000)return json({error:'Demande trop longue'},413);
  let b:any;try{b=JSON.parse(raw);}catch{return json({error:'Demande invalide'},400);}
  if(!b||typeof b!=='object'||Array.isArray(b))return json({error:'Demande invalide'},400);
  const action=b.action;
  if(!['list','subject-page','get','count','liked','toggle','create','delete'].includes(action))return json({error:'Action inconnue'},400);
  const token=req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
  let uid='',name='',moderator=false;
  if(token){
   try{
    const {payload}=await jwtVerify(token,jwks,{issuer:'https://securetoken.google.com/lecture-entre-les-lignes',audience:'lecture-entre-les-lignes',algorithms:['RS256'],requiredClaims:['sub','exp','iat']});
    uid=String(payload.sub||'');
    if(!uid||uid.length>128)return json({error:'Compte invalide'},401);
    name=clean(payload.name,80)||'Membre Bouquinote';
    moderator=payload.email_verified===true&&String(payload.email||'').toLowerCase()==='quentinmorel1912@gmail.com';
   }catch{return json({error:'Session expirée. Reconnecte-toi.'},401);}
  }
  if(['liked','toggle','create','delete'].includes(action)&&!uid)return json({error:'Connecte-toi pour continuer.'},401);
  const display=(r:any)=>({id:r.id,bookId:r.book_id,bookTitle:r.book_title,theme:r.theme,spoiler:r.spoiler,isComment:r.is_comment===true,text:r.body,authorName:r.author_name,authorUid:uid&&r.author_uid===uid?uid:'',likeCount:r.like_count,createdAt:r.created_at});
  async function find(id:string){const {data,error}=await db.from('bouquinote_faq_visible').select('*').eq('id',id).maybeSingle();if(error)throw error;return data;}
  if(action==='subject-page'){
   if(!validSubject(b.bookId)||b.theme&&!themes.has(b.theme))return json({error:'Sujet ou thème invalide'},400);
   const page=Number.isSafeInteger(b.page)?Math.min(100000,Math.max(1,b.page)):1;
   const pageSize=20;
   const search=clean(b.search,100).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/œ/g,'o');
   const {data,error}=await db.rpc('bouquinote_faq_subject_page',{
    p_subject:b.bookId,p_search:search,p_theme:b.theme||'',
    p_order:b.order==='recent'?'recent':'likes',
    p_filter:['open','answered'].includes(b.filter)?b.filter:'',
    p_offset:(page-1)*pageSize,p_size:pageSize+1
   });
   if(error)throw error;
   return json({hasMore:data.length>pageSize,items:data.slice(0,pageSize).map((row:any)=>({...display(row),answers:row.contributions}))});
  }
  if(action==='list'){
   if(b.parentId!=null&&!validId(b.parentId))return json({error:'Question invalide'},400);
   if(b.bookId!=null&&!validSubject(b.bookId))return json({error:'Sujet invalide'},400);
   const max=Math.min(200,Math.max(1,Number.isInteger(b.limit)?b.limit:200));
   let q=db.from('bouquinote_faq_visible').select('*');
   q=b.parentId?q.eq('parent_id',b.parentId):q.is('parent_id',null);
   if(b.parentId&&b.answersOnly===true)q=q.eq('is_comment',false);
   if(b.bookId)q=q.eq('book_id',b.bookId);
   if(b.order==='likes')q=q.order('like_count',{ascending:false});
   const {data,error}=await q.order('created_at',{ascending:false}).order('id',{ascending:false}).limit(max);
   if(error)throw error;return json({items:(data||[]).map(display)});
  }
  if(action==='count'){
   if(!validId(b.parentId))return json({error:'Question invalide'},400);
   const {count,error}=await db.from('bouquinote_faq_visible').select('id',{count:'exact',head:true}).eq('parent_id',b.parentId);
   if(error)throw error;return json({count:count||0});
  }
  if(action==='create'){
   const parentId=b.parentId??null;
   if(parentId!==null&&!validId(parentId))return json({error:'Question invalide'},400);
   const body=typeof b.text==='string'?b.text.trim():'';
   const max=parentId?1500:400,min=parentId?2:8;
   if(body.length<min||body.length>max)return json({error:'Le texte ne respecte pas la longueur autorisée.'},400);
   let bookId:string,bookTitle:string,theme='',spoiler=false;
   if(parentId){const parent=await find(parentId);if(!parent||parent.parent_id)return json({error:'Question indisponible'},404);bookId=parent.book_id;bookTitle=parent.book_title;}
   else{
    if(!validSubject(b.bookId)||typeof b.bookTitle!=='string'||!b.bookTitle.trim()||b.bookTitle.trim().length>200||!themes.has(b.theme))return json({error:'Sujet ou thème invalide'},400);
    bookId=b.bookId;bookTitle=b.bookTitle.trim();theme=b.theme;spoiler=b.spoiler===true;
    const aliases=[bookId,bookId.replace(/^notices-/,'')];
    const {data:moderation,error}=await db.from('catalogue_moderation').select('book_id,hidden,deleted,quentin_only').in('book_id',[...new Set(aliases)]);
    if(error)throw error;
    if((moderation||[]).some((m:any)=>m.hidden||m.deleted||m.quentin_only))return json({error:'Sujet indisponible'},404);
    if(bookId.startsWith('edition-')){
     const {data:book,error:e}=await db.from('catalogue_editorial_books').select('id,ficha').eq('id',bookId).maybeSingle();
     if(e)throw e;if(!book||book.ficha?.quentinOnly===true)return json({error:'Sujet indisponible'},404);
     bookTitle=clean(book.ficha?.title,200)||bookTitle;
    }
   }
   const {count,error:rateError}=await db.from('bouquinote_faq_messages').select('id',{head:true,count:'exact'}).eq('author_uid',uid).gte('created_at',new Date(Date.now()-3600000).toISOString());
   if(rateError)throw rateError;if((count||0)>=30)return json({error:'Trop de messages en une heure. Réessaie plus tard.'},429);
   const {data,error}=await db.from('bouquinote_faq_messages').insert({parent_id:parentId,book_id:bookId,book_title:bookTitle,theme,spoiler,is_comment:parentId!==null&&b.isComment===true,author_uid:uid,author_name:name,body}).select('id').single();
   if(error)throw error;return json({id:data.id},201);
  }
  if(!validId(b.id))return json({error:'Identifiant invalide'},400);
  const row=await find(b.id);
  if(action==='get')return json({item:row?display(row):null});
  if(!row)return json({error:'Discussion indisponible'},404);
  if(action==='liked'){
   const {data,error}=await db.from('bouquinote_faq_likes').select('message_id').eq('message_id',b.id).eq('author_uid',uid).maybeSingle();
   if(error)throw error;return json({liked:!!data});
  }
  if(action==='toggle'){
   const {data,error}=await db.rpc('bouquinote_faq_toggle',{p_id:b.id,p_uid:uid});
   if(error)throw error;return json(data);
  }
  if(action==='delete'){
   if(row.author_uid!==uid&&!moderator)return json({error:'Suppression non autorisée'},403);
   let q=db.from('bouquinote_faq_messages').delete().eq('id',b.id);
   if(!moderator)q=q.eq('author_uid',uid);
   const {error}=await q;if(error)throw error;return json({ok:true});
  }
  return json({error:'Action inconnue'},400);
 }catch(e){console.error('reader-faq failed',e?.code||e?.name||'error');return json({error:'Service de discussion temporairement indisponible.'},503);}
});
