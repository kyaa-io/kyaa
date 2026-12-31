-- The 일상 list says how many posts the chosen kind has (DAILY-DISCOVERY-R4-0101). list_daily_posts gets p_with_total (default false):
-- without it the answer is what 20270120585000_daily_posts.sql gave, so an app or tab built before this keeps reading it.
begin;
set local lock_timeout='5s';

-- Whether the server draws a card for this body: the same rule as `dailyFeed` (splitLeadMedia after attachSourceCovers), which
-- leaves out a post with no photo and no video cover. A photo is any image node with an address. A cover is a top-level line that
-- is only an Instagram or TikTok post address with a readable mirrored cover. Change this together with those two.
create function public.daily_post_has_picture(p_body jsonb) returns boolean language sql stable security definer set search_path='' as $$
  select jsonb_path_exists(p_body, 'strict $.** ? (@.type == "image" && @.attrs.src.type() == "string")')
    or public.read_public_video_thumbnails(array(
      select line.href from jsonb_array_elements(p_body->'content') paragraph
      cross join lateral (
        select regexp_replace(string_agg(child->>'text', '' order by at), '^\s+|\s+$', '', 'g') as href,
          bool_and(child->>'type' = 'text') as only_text
        from jsonb_array_elements(paragraph->'content') with ordinality as children(child, at)
      ) line
      where paragraph->>'type' = 'paragraph' and line.only_text
        and line.href ~ '^https://(www\.)?(instagram\.com/([A-Za-z0-9._]{1,30}/)?(p|reel)/[A-Za-z0-9_-]+|tiktok\.com/@[A-Za-z0-9_.]+/video/[0-9]+)/?$'
    )) <> '{}'::jsonb
$$;
revoke all on function public.daily_post_has_picture(jsonb) from public, anon, authenticated, service_role;

drop function public.list_daily_posts(uuid, text, timestamptz, uuid, integer, public.content_locale, text);

create function public.list_daily_posts(p_app_user_id uuid, p_category text default null, p_before timestamptz default null,
  p_before_id uuid default null, p_limit integer default 10, p_locale public.content_locale default 'ko', p_creator text default null,
  p_with_total boolean default false)
returns jsonb language sql stable security definer set search_path='' as $$
  with readable as materialized (
    select n.id, n.slug, n.display_published_at, c.slug as celebrity_slug, c.image_url as celebrity_image,
      coalesce(cl.name, c.slug) as celebrity_name, l.title, l.body_json,
      (select jsonb_agg(jsonb_build_array(i.category, i.brand, i.name) order by i.category, i.brand, i.name)
        from public.notice_items i where i.notice_id = n.id and i.is_public and i.creator_confirmed_at is not null) as bundle
    from public.celebrity_notices n
    join public.celebrities c on c.id = n.celebrity_id and c.status = 'published' and c.archived_at is null
    join public.celebrity_notice_localizations l on l.notice_id = n.id and l.locale = p_locale
    left join public.celebrity_localizations cl on cl.celebrity_id = c.id and cl.locale = p_locale
    where n.post_type = 'artist_post' and n.publication_status = 'published' and n.archived_at is null
      and exists (select 1 from public.notice_items i where i.notice_id = n.id and i.is_public and i.creator_confirmed_at is not null)
      and public.creator_listed(c.id)
      and public.fan_web_content_target(p_app_user_id, 'notice', n.id, p_locale) is not null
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
        'coverSize', (select jsonb_build_object('width', t.width, 'height', t.height) from public.video_thumbnails t
          where t.notice_id = p.id order by t.created_at desc, t.id limit 1),
        'commentCount', (select count(*) from public.celebrity_notice_comments x
          where x.notice_id = p.id and public.fan_web_content_target(p_app_user_id, 'notice_comment', x.id, p_locale) is not null),
        'items', (select coalesce(jsonb_agg(public.notice_item_json(i, false) order by i.sort_order, i.created_at), '[]'::jsonb)
          from public.notice_items i where i.notice_id = p.id and i.is_public and i.creator_confirmed_at is not null)
      ) order by p.display_published_at desc, p.id desc) from page p), '[]'::jsonb),
    -- The face rail: only creators with a post here, the latest post first.
    'creators', coalesce((select jsonb_agg(jsonb_build_object('slug', g.celebrity_slug, 'name', g.name, 'image', g.image) order by g.latest desc, g.celebrity_slug)
      from (select celebrity_slug, max(celebrity_name) as name, max(celebrity_image) as image, max(display_published_at) as latest
        from feed group by celebrity_slug) g), '[]'::jsonb),
    'hasMore', (select count(*) from candidates) > least(greatest(coalesce(p_limit, 10), 1), 20)
  )
  -- Every card under the same creator and kind, whatever the page: a post the server leaves out for want of a picture is not
  -- counted. Only on request: an app built before it refuses an unknown key.
  || case when p_with_total then jsonb_build_object('total', (select count(*) from matching m where public.daily_post_has_picture(m.body_json))) else '{}'::jsonb end
$$;

revoke all on function public.list_daily_posts(uuid, text, timestamptz, uuid, integer, public.content_locale, text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.list_daily_posts(uuid, text, timestamptz, uuid, integer, public.content_locale, text, boolean) to service_role;

notify pgrst, 'reload schema';
commit;
