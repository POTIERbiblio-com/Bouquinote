create function public.bouquinote_faq_subject_page(
  p_subject text,
  p_search text,
  p_theme text,
  p_order text,
  p_filter text,
  p_offset integer,
  p_size integer
)
returns table (
  id text, book_id text, book_title text, theme text, spoiler boolean,
  author_uid text, author_name text, body text, like_count integer,
  created_at timestamptz, contributions bigint
)
language sql stable
set search_path = ''
as $$
  with page as (
    select q.id, q.book_id, q.book_title, q.theme, q.spoiler,
           q.author_uid, q.author_name, q.body, q.like_count, q.created_at
    from public.bouquinote_faq_visible q
    where q.book_id = p_subject and q.parent_id is null
      and (p_theme = '' or q.theme = p_theme)
      and (
        p_search = '' or
        strpos(translate(lower(q.body || ' ' || q.author_name), 'àâäçéèêëîïôöùûüÿœ', 'aaaceeeeiioouuuyo'::text), p_search) > 0
      )
      and case p_filter
        when 'open' then not exists (
          select 1 from public.bouquinote_faq_visible a where a.parent_id = q.id
        )
        when 'answered' then not q.spoiler and exists (
          select 1 from public.bouquinote_faq_visible a where a.parent_id = q.id and not a.is_comment
        )
        else true
      end
    order by case when p_order = 'likes' then q.like_count end desc, q.created_at desc, q.id desc
    offset greatest(p_offset, 0)
    limit least(greatest(p_size, 1), 41)
  )
  select q.*,
         (select count(*) from public.bouquinote_faq_visible a where a.parent_id = q.id)
  from page q
  order by case when p_order = 'likes' then q.like_count end desc, q.created_at desc, q.id desc
$$;

revoke all on function public.bouquinote_faq_subject_page(text,text,text,text,text,integer,integer) from public, anon, authenticated;
grant execute on function public.bouquinote_faq_subject_page(text,text,text,text,text,integer,integer) to service_role;
