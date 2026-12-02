alter table public.bouquinote_faq_messages
  add column is_comment boolean not null default false,
  add constraint bouquinote_faq_comment_parent_check
    check (not is_comment or parent_id is not null);

create or replace view public.bouquinote_faq_visible
with (security_invoker = true) as
select f.id, f.parent_id, f.book_id, f.book_title, f.theme, f.spoiler,
       f.author_uid, f.author_name, f.body, f.like_count, f.created_at, f.is_comment
from public.bouquinote_faq_messages f
where not exists (
  select 1 from public.catalogue_moderation m
  where m.book_id in (f.book_id, regexp_replace(f.book_id, '^notices-', ''))
    and (m.hidden or m.deleted or m.quentin_only)
);
