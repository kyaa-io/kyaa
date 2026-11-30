-- Post list video mark (FB-1130-POST-NEIGHBOR-THUMB-R2): every post list now draws a play mark on a video cover. For a fan
-- post the key already says video; a group attachment answered only its id, so a video one now also answers "kind": "video".
-- Same function, same rows, same owner and grants (create or replace). The only change is that one added key.
-- Order: either way. The web ignores an unknown key, and without this function change a group video cover just has no mark.
-- Rollback: run the read_public_post_media definition of 20270116170000_post_list_thumbnails.sql with create or replace.
begin;
set local lock_timeout = '5s';

-- Keys 'fan:<id>', 'group:<id>', 'notice:<id>'. fan: {"image": asset id} or {"video": media id}; group: {"media": media id}
-- plus "kind": "video" for a video; notice (creator page notice): {"nodes": [media node, ...]}. A post without media, or one
-- the reader may not see, is absent.
create or replace function public.read_public_post_media(
  p_actor uuid, p_fan_ids uuid[], p_group_ids uuid[], p_notice_ids uuid[], p_locale public.content_locale default 'ko'
) returns jsonb language sql stable security definer set search_path = '' as $$
  with fan as (
    select p.id, public.fan_web_post_json(p_actor, p.id, p_locale) post
    from public.fan_posts p
    where cardinality(p_fan_ids) <= 50 and p.id = any (p_fan_ids)
      and p.visibility = 'public' and p.deleted_at is null and p.hidden_at is null
  ), media as (
    select 'fan:' || f.id key,
      case when f.post->'assets'->0->>'id' is not null then jsonb_build_object('image', f.post->'assets'->0->>'id')
           when f.post->'video'->>'id' is not null then jsonb_build_object('video', f.post->'video'->>'id') end value
    from fan f
    union all
    select 'group:' || p.id,
      (select jsonb_build_object('media', a.id) || case when a.kind = 'video' then jsonb_build_object('kind', 'video') else '{}'::jsonb end
         from public.mobile_media_assets a
        where a.attached_type = 'group_post' and a.attached_id = p.id and a.state = 'ready'
          and a.storage_deleted_at is null and a.cleanup_requested_at is null
          and (a.kind = 'image' or (a.kind = 'video' and a.thumbnail_path is not null))
        order by a.position, a.id limit 1)
    from public.group_posts p
    join public.group_pages g on g.id = p.page_id
    where cardinality(p_group_ids) <= 50 and p.id = any (p_group_ids)
      and p.visibility = 'public' and p.removed_at is null and g.status = 'published'
      and public.group_scope_visible(p_actor, g.id)
    union all
    select 'notice:' || n.id,
      nullif(jsonb_build_object('nodes', jsonb_path_query_array(l.body_json,
        'strict $.** ? (@.type == "image" || @.type == "video" || @.type == "noticeMedia" || @.type == "externalVideo")')),
        '{"nodes": []}'::jsonb)
    from public.celebrity_notices n
    join public.celebrities c on c.id = n.celebrity_id
    join public.celebrity_notice_localizations l on l.notice_id = n.id and l.locale = p_locale
    where cardinality(p_notice_ids) <= 50 and n.id = any (p_notice_ids)
      and n.publication_status = 'published' and n.archived_at is null and n.visibility = 'public'
      and c.status = 'published' and c.archived_at is null
  )
  select coalesce(jsonb_object_agg(m.key, m.value), '{}'::jsonb) from media m where m.value is not null
$$;

notify pgrst, 'reload schema';
commit;
