import {generateKeyPair, exportJWK, SignJWT, createLocalJWKSet} from 'npm:jose@5.9.6';
const assertEquals=(a:unknown,b:unknown)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw new Error('attendu '+JSON.stringify(b)+' obtenu '+JSON.stringify(a));};
const {publicKey, privateKey} = await generateKeyPair('RS256');
const jwk = {...await exportJWK(publicKey), kid: 'k1', alg: 'RS256'};
(globalThis as any).__TEST_JWKS__ = createLocalJWKSet({keys: [jwk]});
const other = await generateKeyPair('RS256');
Deno.env.set('SUPABASE_URL', 'http://db.test'); Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'service');
let handler: (r: Request) => Promise<Response>;
(Deno as any).serve = (h: any) => { handler = h; };
// Faux PostgREST : enregistre les requêtes et renvoie la réponse programmée.
const calls: string[] = []; let reply: any = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (input: any, init?: any) => {
  const url = typeof input === 'string' ? input : input.url;
  if (!url.startsWith('http://db.test')) return realFetch(input, init);
  calls.push((init?.method || 'GET') + ' ' + decodeURIComponent(url.replace('http://db.test/rest/v1/', '')));
  return new Response(JSON.stringify(reply), {status: 200, headers: {'Content-Type': 'application/json', 'Content-Range': '0-0/3'}});
};
await import('./fn_test_build.ts');
const token = (email: string, verified = true, key = privateKey) => new SignJWT({email, email_verified: verified})
  .setProtectedHeader({alg: 'RS256', kid: 'k1'}).setIssuer('https://securetoken.google.com/lecture-entre-les-lignes')
  .setAudience('lecture-entre-les-lignes').setSubject('uid-1').setIssuedAt().setExpirationTime('1h').sign(key);
const call = async (body: unknown, auth?: string, method = 'POST') => {
  const r = await handler(new Request('http://fn', {method, headers: {...(auth ? {Authorization: 'Bearer ' + auth} : {}), Origin: 'https://potierbiblio-com.github.io'}, body: method === 'POST' ? JSON.stringify(body) : undefined}));
  return {status: r.status, body: method === 'OPTIONS' ? null : await r.json(), origin: r.headers.get('Access-Control-Allow-Origin')};
};
const Q = await token('quentinmorel1912@gmail.com');
Deno.test('OPTIONS répond avec l’origine autorisée', async () => { const r = await call(null, undefined, 'OPTIONS'); assertEquals(r.status, 200); assertEquals(r.origin, 'https://potierbiblio-com.github.io'); });
Deno.test('sans jeton : 401', async () => assertEquals((await call({action: 'overview'})).status, 401));
Deno.test('jeton signé par une autre clé : 401', async () => assertEquals((await call({action: 'overview'}, await token('quentinmorel1912@gmail.com', true, other.privateKey))).status, 401));
Deno.test('autre compte (Julie) : 403', async () => assertEquals((await call({action: 'overview'}, await token('juliepotier2006@gmail.com'))).status, 403));
Deno.test('adresse de Quentin non vérifiée : 403', async () => assertEquals((await call({action: 'overview'}, await token('quentinmorel1912@gmail.com', false))).status, 403));
Deno.test('action inconnue : 400', async () => assertEquals((await call({action: 'drop'}, Q)).status, 400));
Deno.test('suppression avec type invalide : 400', async () => assertEquals((await call({action: 'delete', kind: 'books', id: 'x'}, Q)).status, 400));
Deno.test('feed avec curseur invalide : 400', async () => assertEquals((await call({action: 'feed', before: 'hier'}, Q)).status, 400));
Deno.test('suppression d’un élément absent : 404', async () => { reply = []; assertEquals((await call({action: 'delete', kind: 'question', id: 'abc'}, Q)).status, 404); });
Deno.test('suppression d’une critique : vise la bonne table et l’id', async () => {
  calls.length = 0; reply = [{id: 'r1'}];
  const r = await call({action: 'delete', kind: 'review', id: 'r1'}, Q);
  assertEquals(r.status, 200); assertEquals(calls.length, 1);
  assertEquals(calls[0].startsWith('DELETE catalogue_reader_reviews?id=eq.r1'), true);
});
Deno.test('feed questions : filtre parent_id null et tri par date', async () => {
  calls.length = 0;
  reply = [{id: 'q1', parent_id: null, book_id: 'b', book_title: 'Sapiens', author_name: 'Léa', body: 'Pourquoi Évolution ?', like_count: 2, spoiler: false, is_comment: false, created_at: '2026-12-01T10:00:00Z'}];
  const r = await call({action: 'feed', kind: 'question', search: 'evolution'}, Q);
  assertEquals(r.status, 200); assertEquals(r.body.items.length, 1); assertEquals(r.body.items[0].kind, 'question');
  assertEquals(calls[0].includes('parent_id=is.null'), true); assertEquals(calls[0].includes('order=created_at.desc'), true);
});
