-- The 일상 list says how many posts the chosen kind has (DAILY-DISCOVERY-R4-0101). list_daily_posts gets p_cards (only posts
-- with a picture, and the picture) and p_total (the count), both default false: without them the
-- answer is what 20270120585000_daily_posts.sql gave, so an app built before this keeps reading it.
begin;
set local lock_timeout='5s';

-- The address of a paragraph that is only an Instagram or TikTok post address, read the way the web reads it (`bareLinkLine`, then
-- `sourcePlatform`): every child is text, the text without the space around it is one such address, `www.` may stand for `https://www.`, and
-- no link in it opens another address. Null for any other line. supabase/tests/source_address_line.sql and
-- apps/web/server/notice/source-cover.test.ts hold both readers to one table of lines.
create function public.source_address_line(p_paragraph jsonb) returns text language sql immutable set search_path='' as $$
  with children as (
    select child, n from jsonb_array_elements(case when p_paragraph->>'type' = 'paragraph' and jsonb_typeof(p_paragraph->'content') = 'array'
      then p_paragraph->'content' end) with ordinality as children(child, n)
  ), line as (
    -- The characters are the ones String.prototype.trim takes away.
    select btrim(string_agg(coalesce(child->>'text', ''), '' order by n),
        E'\t\n\x0B\f\r \u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF') as written,
      coalesce(bool_and(coalesce(child->>'type' = 'text', false)), false) as only_text
    from children
  ), address as (
    select written, case when written ~* '^www\.' then 'https://' || written else written end as href from line where only_text
  )
  select href from address
  where href ~ '^https://(www\.)?(instagram\.com/([A-Za-z0-9._]{1,30}/)?(p|reel)/[A-Za-z0-9_-]+|tiktok\.com/@[A-Za-z0-9_.]+/video/[0-9]+)/?$'
    and not exists (select from children
      cross join jsonb_array_elements(case when jsonb_typeof(child->'marks') = 'array' then child->'marks' end) as marks(mark)
      where mark->>'type' = 'link' and coalesce(mark->'attrs'->>'href', '') not in (href, written))
$$;
revoke all on function public.source_address_line(jsonb) from public, anon, authenticated, service_role;

-- The picture of a post's card, or null when the post has none and so is not a card. This is the only place that decides it: the server
-- draws every row it is given. The first photo of the body; else the mirrored cover (`read_public_video_thumbnails`) of the first top-level
-- address line that has one, among the first 100 addresses as `attachSourceCovers` reads them for the post's own page.
create function public.daily_post_picture(p_body jsonb) returns jsonb language sql stable security definer set search_path='' as $$
  with photo as (
    select jsonb_path_query_first(p_body, 'strict $.** ? (@.type == "image" && @.attrs.src.type() == "string")')->'attrs' as attrs
  ), addresses as (
    -- Each address once, where it first stands, so the limit counts addresses.
    select href, min(at) as at
    from (select public.source_address_line(paragraph) as href, at from jsonb_array_elements(p_body->'content') with ordinality as paragraphs(paragraph, at)) lines
    where href is not null group by href order by min(at) limit 100
  ), covers as (
    select public.read_public_video_thumbnails(array(select href from addresses)) as by_href where (select attrs from photo) is null
  ), cover as (
    select split_part(c.by_href->>a.href, '?', 1) as src from covers c join addresses a on c.by_href ? a.href order by a.at limit 1
  )
  select jsonb_build_object('kind', 'photo', 'src', attrs->'src',
      'width', jsonb_path_query_first(attrs, '$.width ? (@ > 0)'), 'height', jsonb_path_query_first(attrs, '$.height ? (@ > 0)'))
    from photo where attrs is not null
  union all
  select jsonb_build_object('kind', 'cover', 'src', c.src, 'width', t.width, 'height', t.height)
    from cover c join public.video_thumbnails t on t.id = regexp_replace(c.src, '^.*/', '')::uuid
$$;
revoke all on function public.daily_post_picture(jsonb) from public, anon, authenticated, service_role;

drop function public.list_daily_posts(uuid, text, timestamptz, uuid, integer, public.content_locale, text);

create function public.list_daily_posts(p_app_user_id uuid, p_category text default null, p_before timestamptz default null,
  p_before_id uuid default null, p_limit integer default 10, p_locale public.content_locale default 'ko', p_creator text default null,
  p_cards boolean default false, p_total boolean default false)
returns jsonb language sql stable security definer set search_path='' as $$
  with posts as materialized (
    select n.id, n.slug, n.display_published_at, c.slug as celebrity_slug, c.image_url as celebrity_image,
      coalesce(cl.name, c.slug) as celebrity_name, l.title, l.body_json,
      (select jsonb_agg(jsonb_build_array(i.category, i.brand, i.name) order by i.category, i.brand, i.name)
        from public.notice_items i where i.notice_id = n.id and i.is_public and i.creator_confirmed_at is not null) as bundle,
      case when p_cards then public.daily_post_picture(l.body_json) end as picture
    from public.celebrity_notices n
    join public.celebrities c on c.id = n.celebrity_id and c.status = 'published' and c.archived_at is null
    join public.celebrity_notice_localizations l on l.notice_id = n.id and l.locale = p_locale
    left join public.celebrity_localizations cl on cl.celebrity_id = c.id and cl.locale = p_locale
    where n.post_type = 'artist_post' and n.publication_status = 'published' and n.archived_at is null
      and exists (select 1 from public.notice_items i where i.notice_id = n.id and i.is_public and i.creator_confirmed_at is not null)
      and public.creator_listed(c.id)
      and public.fan_web_content_target(p_app_user_id, 'notice', n.id, p_locale) is not null
  ), readable as materialized (
    -- With p_cards a post without a picture is not in the list at all: not in the rows, the creators, `hasMore` or the count of p_total.
    select * from posts where picture is not null or not p_cards
  ), feed as materialized (
    -- The same items posted again by the same creator within 24 hours (one video on two platforms) show once: the newest.
    select r.* from readable r
    where not exists (select 1 from readable m where m.celebrity_slug = r.celebrity_slug and m.bundle = r.bundle
      and (m.display_published_at, m.id) > (r.display_published_at, r.id)
      and m.display_published_at < r.display_published_at + interval '24 hours')
  ), matching as materialized (
    select f.* from feed f
    where (p_creator is null or f.celebrity_slug = p_creator)
      and (p_category is null or exists (select 1 from public.notice_items i where i.notice_id = f.id and i.is_public
        and i.creator_confirmed_at is not null and i.category = p_category))
  ), candidates as materialized (
    select f.* from matching f
    where (p_before is null or (f.display_published_at, f.id) < (p_before, p_before_id))
    order by f.display_published_at desc, f.id desc
    limit least(greatest(coalesce(p_limit, 10), 1), 20) + 1
  ), page as (
    select * from candidates order by display_published_at desc, id desc limit least(greatest(coalesce(p_limit, 10), 1), 20)
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'slug', p.slug, 'title', p.title, 'body', p.body_json, 'publishedAt', p.display_published_at,
        'celebritySlug', p.celebrity_slug, 'celebrityName', p.celebrity_name, 'celebrityImage', p.celebrity_image,
        'likeCount', (select count(*) from public.celebrity_notice_likes r
          join public.app_users u on u.id = r.app_user_id and u.status = 'active' where r.notice_id = p.id),
        'viewerLiked', exists (select 1 from public.celebrity_notice_likes r where r.notice_id = p.id and r.app_user_id = p_app_user_id),
        'commentCount', (select count(*) from public.celebrity_notice_comments x
          where x.notice_id = p.id and public.fan_web_content_target(p_app_user_id, 'notice_comment', x.id, p_locale) is not null),
        'items', (select coalesce(jsonb_agg(public.notice_item_json(i, false) order by i.sort_order, i.created_at), '[]'::jsonb)
          from public.notice_items i where i.notice_id = p.id and i.is_public and i.creator_confirmed_at is not null)
      ) || case when p_cards then jsonb_build_object('picture', p.picture)
        else jsonb_build_object('coverSize', (select jsonb_build_object('width', t.width, 'height', t.height) from public.video_thumbnails t
          where t.notice_id = p.id order by t.created_at desc, t.id limit 1)) end order by p.display_published_at desc, p.id desc) from page p), '[]'::jsonb),
    -- The face rail: only creators with a post here, the latest post first.
    'creators', coalesce((select jsonb_agg(jsonb_build_object('slug', g.celebrity_slug, 'name', g.name, 'image', g.image) order by g.latest desc, g.celebrity_slug)
      from (select celebrity_slug, max(celebrity_name) as name, max(celebrity_image) as image, max(display_published_at) as latest
        from feed group by celebrity_slug) g), '[]'::jsonb),
    'hasMore', (select count(*) from candidates) > least(greatest(coalesce(p_limit, 10), 1), 20)
  )
  -- Counted only when asked for: every post under the same creator and kind, whatever the page.
  || case when p_total then jsonb_build_object('total', (select count(*) from matching)) else '{}'::jsonb end
$$;

revoke all on function public.list_daily_posts(uuid, text, timestamptz, uuid, integer, public.content_locale, text, boolean, boolean) from public, anon, authenticated, service_role;
grant execute on function public.list_daily_posts(uuid, text, timestamptz, uuid, integer, public.content_locale, text, boolean, boolean) to service_role;

notify pgrst, 'reload schema';
commit;
