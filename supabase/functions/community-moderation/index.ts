// Tableau de modération de la communauté Bouquinote, réservé au compte de Quentin.
// Toutes les vérifications d'accès ont lieu ici, côté serveur : le jeton Firebase est
// contrôlé (signature, émetteur, audience, adresse vérifiée) avant toute lecture.
// Les tables restent fermées au public (RLS sans politique) ; seule la clé service les lit.
import {createRemoteJWKSet, jwtVerify} from 'https://esm.sh/jose@5.9.6';
import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const jwks = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));
const MODERATOR = 'quentinmorel1912@gmail.com';
const ALLOWED_ORIGINS = ['https://potierbiblio-com.github.io', 'http://localhost:8765'];
const KINDS = ['review', 'review-comment', 'question', 'answer', 'faq-comment'] as const;
type Kind = typeof KINDS[number];

function headers(req: Request) {
  const origin = req.headers.get('Origin') || '';
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization,content-type,apikey',
    'Access-Control-Allow-Methods': 'POST,OPTIONS',
    'Content-Type': 'application/json',
    'Vary': 'Origin',
  };
}

const since = (days: number) => new Date(Date.now() - days * 864e5).toISOString();
const clean = (value: unknown, max = 80) => String(value ?? '').trim().slice(0, max);
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/;

Deno.serve(async req => {
  const h = headers(req);
  const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), {status, headers: h});
  if (req.method === 'OPTIONS') return new Response('ok', {headers: h});
  if (req.method !== 'POST') return json({error: 'Méthode non autorisée'}, 405);
  try {
    const token = req.headers.get('Authorization')?.replace(/^Bearer /, '');
    if (!token) return json({error: 'Connexion requise'}, 401);
    let payload;
    try {
      ({payload} = await jwtVerify(token, jwks, {
        issuer: 'https://securetoken.google.com/lecture-entre-les-lignes',
        audience: 'lecture-entre-les-lignes',
        algorithms: ['RS256'],
      }));
    } catch {
      return json({error: 'Session expirée. Reconnecte-toi.'}, 401);
    }
    const email = String(payload.email || '').toLowerCase();
    if (payload.email_verified !== true || email !== MODERATOR) return json({error: 'Accès réservé'}, 403);

    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {auth: {persistSession: false}});
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || '');

    const count = async (table: string, build: (q: any) => any = q => q) => {
      const {count, error} = await build(db.from(table).select('*', {count: 'exact', head: true}));
      if (error) throw error;
      return count ?? 0;
    };

    if (action === 'overview') {
      const week = since(7);
      const faq = 'bouquinote_faq_messages';
      const [reviews, reviewComments, reviewLikes, questions, answers, faqComments, faqLikes,
        reviewsWeek, commentsWeek, questionsWeek, answersWeek] = await Promise.all([
        count('catalogue_reader_reviews'),
        count('reader_review_comments'),
        count('reader_review_likes'),
        count(faq, q => q.is('parent_id', null)),
        count(faq, q => q.not('parent_id', 'is', null).eq('is_comment', false)),
        count(faq, q => q.not('parent_id', 'is', null).eq('is_comment', true)),
        count('bouquinote_faq_likes'),
        count('catalogue_reader_reviews', q => q.gte('updated_at', week)),
        count('reader_review_comments', q => q.gte('created_at', week)),
        count(faq, q => q.is('parent_id', null).gte('created_at', week)),
        count(faq, q => q.not('parent_id', 'is', null).gte('created_at', week)),
      ]);
      const {data: allQuestions, error: qErr} = await db.from(faq)
        .select('id,book_id,book_title,body,author_name,like_count,created_at').is('parent_id', null)
        .order('like_count', {ascending: false}).order('created_at', {ascending: false}).limit(500);
      if (qErr) throw qErr;
      const ids = (allQuestions || []).map((q: any) => q.id);
      const answered = new Set<string>();
      for (let i = 0; i < ids.length; i += 200) {
        const {data, error} = await db.from(faq).select('parent_id').in('parent_id', ids.slice(i, i + 200)).eq('is_comment', false);
        if (error) throw error;
        for (const row of data || []) answered.add(row.parent_id);
      }
      const unanswered = (allQuestions || []).filter((q: any) => !answered.has(q.id))
        .sort((a: any, b: any) => a.created_at.localeCompare(b.created_at));
      const {data: ratings, error: rErr} = await db.from('catalogue_reader_reviews').select('rating');
      if (rErr) throw rErr;
      const avg = ratings?.length ? ratings.reduce((s: number, r: any) => s + Number(r.rating || 0), 0) / ratings.length : null;
      return json({
        totals: {reviews, reviewComments, reviewLikes, questions, answers, faqComments, faqLikes, unanswered: unanswered.length},
        week: {reviews: reviewsWeek, reviewComments: commentsWeek, questions: questionsWeek, replies: answersWeek},
        averageRating: avg === null ? null : Math.round(avg * 10) / 10,
        topQuestions: (allQuestions || []).slice(0, 5),
        unanswered: unanswered.slice(0, 10),
      });
    }

    if (action === 'feed') {
      const kind = String(body.kind || 'all');
      if (kind !== 'all' && !KINDS.includes(kind as Kind)) return json({error: 'Filtre invalide'}, 400);
      const before = body.before ? String(body.before) : '';
      if (before && !ISO.test(before)) return json({error: 'Page invalide'}, 400);
      const search = clean(body.search).toLowerCase();
      const limit = 30;
      const want = (k: Kind) => kind === 'all' || kind === k;
      const page = (q: any, column: string) => (before ? q.lt(column, before) : q).order(column, {ascending: false}).limit(limit);
      const items: any[] = [];
      if (want('review')) {
        const {data, error} = await page(db.from('catalogue_reader_reviews').select('id,book_id,reviewer_name,rating,review,spoiler,updated_at'), 'updated_at');
        if (error) throw error;
        for (const r of data || []) items.push({kind: 'review', id: r.id, book_id: r.book_id, author: r.reviewer_name || 'Lecteur', text: r.review, rating: r.rating, spoiler: r.spoiler, date: r.updated_at});
      }
      if (want('review-comment')) {
        const {data, error} = await page(db.from('reader_review_comments').select('id,review_id,display_name,body,created_at'), 'created_at');
        if (error) throw error;
        const reviewIds = [...new Set((data || []).map((c: any) => c.review_id))];
        const books = new Map<string, string>();
        if (reviewIds.length) {
          const {data: parents, error: pErr} = await db.from('catalogue_reader_reviews').select('id,book_id').in('id', reviewIds);
          if (pErr) throw pErr;
          for (const p of parents || []) books.set(p.id, p.book_id);
        }
        for (const c of data || []) items.push({kind: 'review-comment', id: c.id, book_id: books.get(c.review_id) || '', author: c.display_name, text: c.body, date: c.created_at});
      }
      if (want('question') || want('answer') || want('faq-comment')) {
        let q = db.from('bouquinote_faq_messages').select('id,parent_id,book_id,book_title,author_name,body,like_count,spoiler,is_comment,created_at');
        if (kind === 'question') q = q.is('parent_id', null);
        if (kind === 'answer') q = q.not('parent_id', 'is', null).eq('is_comment', false);
        if (kind === 'faq-comment') q = q.not('parent_id', 'is', null).eq('is_comment', true);
        const {data, error} = await page(q, 'created_at');
        if (error) throw error;
        for (const m of data || []) items.push({
          kind: m.parent_id ? (m.is_comment ? 'faq-comment' : 'answer') : 'question',
          id: m.id, book_id: m.book_id, book_title: m.book_title, author: m.author_name, text: m.body,
          likes: m.like_count, spoiler: m.spoiler, date: m.created_at,
        });
      }
      const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
      // Titre du livre pour les critiques et leurs commentaires (les questions le stockent déjà).
      const missing = [...new Set(items.filter(i => !i.book_title && i.book_id).map(i => i.book_id))];
      if (missing.length) {
        const {data: books, error: bErr} = await db.from('catalogue_editorial_books').select('id,title:ficha->>title').in('id', missing);
        if (bErr) throw bErr;
        const titles = new Map((books || []).map((b: any) => [b.id, b.title]));
        for (const i of items) if (!i.book_title) i.book_title = titles.get(i.book_id) || '';
      }
      const filtered = items
        .filter(i => !search || fold(`${i.author} ${i.text} ${i.book_title || ''}`).includes(fold(search)))
        .sort((a, b) => String(b.date).localeCompare(String(a.date)))
        .slice(0, limit);
      return json({items: filtered, next: filtered.length === limit ? filtered.at(-1).date : null});
    }

    if (action === 'delete') {
      const kind = String(body.kind || '') as Kind;
      const id = clean(body.id, 120);
      if (!KINDS.includes(kind) || !id) return json({error: 'Demande invalide'}, 400);
      const table = kind === 'review' ? 'catalogue_reader_reviews'
        : kind === 'review-comment' ? 'reader_review_comments' : 'bouquinote_faq_messages';
      // Les réponses, commentaires et j'aime liés sont supprimés en cascade par la base.
      const {data, error} = await db.from(table).delete().eq('id', id).select('id');
      if (error) throw error;
      if (!data?.length) return json({error: 'Élément introuvable ou déjà supprimé'}, 404);
      console.log(JSON.stringify({moderation: 'delete', kind, id, by: payload.sub, at: new Date().toISOString()}));
      return json({ok: true});
    }

    return json({error: 'Action inconnue'}, 400);
  } catch (err) {
    console.error('community-moderation', err);
    return json({error: 'Service temporairement indisponible'}, 500);
  }
});
