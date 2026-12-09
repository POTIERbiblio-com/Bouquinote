# Vérifie que chaque étape des tutoriels guidés pointe vers un élément visible du site.
# Usage : python3 -m http.server 8765 (à la racine), puis python3 tests/verifier_tutoriels.py
import asyncio,json
from playwright.async_api import async_playwright
G=json.load(open('videos/narration/v2/etapes.json'))
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        res=[]
        for w in (1280,420):
            pg=await b.new_page(viewport={'width':w,'height':800})
            await pg.route('https://www.gstatic.com/**',lambda r:r.abort())
            for gid,g in G.items():
                cur=None
                for i,st in enumerate(g['steps'],1):
                    path=st.get('path')
                    if path and path!='@previous' and path!=cur:
                        await pg.goto('http://localhost:8765/'+path); await pg.wait_for_timeout(1200); cur=path
                    if path=='@previous':
                        # étape après un clic : suivre le lien cliqué précédemment
                        if prev_href: await pg.goto('http://localhost:8765/'+prev_href); await pg.wait_for_timeout(1200); cur=prev_href
                    loc=pg.locator(st['selector']).first
                    n=await pg.locator(st['selector']).count()
                    vis=await loc.is_visible() if n else False
                    prev_href=(await loc.get_attribute('href')) if n and st.get('action')=='click' else None
                    if prev_href and prev_href.startswith('http'): prev_href=None
                    res.append((w,gid,i,st.get('page'),st['selector'],n,vis))
            await pg.close()
        await b.close()
    bad=[r for r in res if not r[6]]
    print(len(res)//2,'étapes ;',len(bad),'introuvables ou masquées (desktop/mobile)')
    for r in bad: print(r)
asyncio.run(main())
