import asyncio,json
from playwright.async_api import async_playwright
STUB_APP="export const initializeApp=()=>({});export const getApps=()=>[];"
def stub_auth(email):
    return """const acc=%s;export const getAuth=()=>({currentUser:acc,authStateReady:async()=>{}});export const onAuthStateChanged=(a,cb)=>{setTimeout(()=>cb(acc),10);return()=>{}};export const reload=async()=>{};""" % (json.dumps(email and {"uid":"u1","email":email,"emailVerified":True})[:-1]+',"getIdToken":async()=>"tok"}' if email else 'null')
OV={"totals":{"reviews":2,"reviewComments":0,"reviewLikes":1,"questions":11,"answers":10,"faqComments":0,"faqLikes":1,"unanswered":1},"week":{"reviews":1,"reviewComments":0,"questions":3,"replies":2},"averageRating":4.5,
 "topQuestions":[{"id":"q1","book_id":"sapiens","book_title":"Sapiens","body":"Quel chapitre lire en premier ?","author_name":"Léa","like_count":3,"created_at":"2026-12-01T10:00:00Z"}],
 "unanswered":[{"id":"q2","book_id":"la-chute","book_title":"La Chute","body":"Qui est vraiment Clamence ?","author_name":"Tom","like_count":0,"created_at":"2026-12-02T10:00:00Z"}]}
FEED={"items":[{"kind":"review","id":"r1","book_id":"la-chute","author":"Julie","text":"Un monologue fascinant.","rating":5,"date":"2026-12-05T10:00:00Z"},{"kind":"question","id":"q2","book_id":"la-chute","book_title":"La Chute","author":"Tom","text":"Qui est vraiment Clamence ?","likes":0,"date":"2026-12-02T10:00:00Z"}],"next":None}
async def run(email,shot,width):
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        pg=await b.new_page(viewport={'width':width,'height':900}); errs=[]; calls=[]
        pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.on('dialog',lambda d:asyncio.ensure_future(d.accept()))
        async def gs(route):
            u=route.request.url
            await route.fulfill(content_type='text/javascript',body=STUB_APP if 'firebase-app' in u else stub_auth(email))
        await pg.route('https://www.gstatic.com/**',gs)
        async def fn(route):
            body=json.loads(route.request.post_data or '{}'); calls.append(body['action'])
            data={'overview':OV,'feed':FEED,'delete':{"ok":True}}.get(body['action'],{})
            await route.fulfill(content_type='application/json',body=json.dumps(data),headers={'Access-Control-Allow-Origin':'*'})
        await pg.route('**/functions/v1/community-moderation',fn)
        await pg.route('https://fonts.googleapis.com/**',lambda r:r.abort())
        await pg.goto('http://localhost:8765/moderation.html'); await pg.wait_for_timeout(1500)
        status=await pg.inner_text('#moderation-status'); visible=await pg.is_visible('#moderation')
        out={'email':email,'status':status,'visible':visible,'errors':errs}
        if visible:
            out['stats']=await pg.locator('.mod-stat').count(); out['items']=await pg.locator('.mod-item').count()
            await pg.screenshot(path=shot,full_page=True)
            await pg.locator('.mod-delete').first.click(); await pg.wait_for_timeout(500)
            out['after_delete']=await pg.locator('.mod-item').count(); out['feedstatus']=await pg.inner_text('#mod-feed-status')
        out['calls']=calls; print(out); await b.close()
async def main():
    await run('quentinmorel1912@gmail.com','/home/claude/data/moderation_ordinateur.png',1280)
    await run('quentinmorel1912@gmail.com','/home/claude/data/moderation_mobile.png',390)
    await run('juliepotier2006@gmail.com',None,390)
    await run(None,None,390)
asyncio.run(main())
