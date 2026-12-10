begin;
set local lock_timeout = '5s';
-- Restoring the old category constraint also guards against losing existing news.
alter table public.home_notices
  drop constraint home_notices_category_check,
  add constraint home_notices_category_check check (category in ('guide','creator','event','update')),
  drop constraint home_news_metadata,
  drop column news_creator_id,
  drop column source_title,
  drop column source_name,
  drop column source_url;
create or replace function public.read_public_home_notices(
  p_locale public.content_locale,
  p_before_pinned boolean default null,
  p_before timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 20
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_rows jsonb;
begin
  if p_locale is null or p_limit is null or p_limit < 1 or p_limit > 20 then raise exception 'invalid home notice page' using errcode = '22023'; end if;
  if (p_before_pinned is null) <> (p_before is null) or (p_before is null) <> (p_before_id is null) then
    raise exception 'invalid home notice cursor' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(x.item order by x.pinned desc, x.published_at desc, x.id desc), '[]'::jsonb) into v_rows from (
    select n.pinned, n.published_at, n.id, jsonb_build_object('id', n.id, 'slug', n.slug, 'category', n.category, 'pinned', n.pinned,
      'publishedAt', n.published_at, 'title', l.title,
      'viewCount', (select count(*) from public.home_notice_views v where v.notice_id = n.id),
      'likeCount', (select count(*) from public.home_notice_reactions r join public.app_users u on u.id = r.app_user_id and u.status = 'active' where r.notice_id = n.id and r.reaction = 'like'),
      'commentCount', (select count(*) from public.home_notice_comments c join public.app_users u on u.id = c.app_user_id and u.status = 'active' where c.notice_id = n.id and c.deleted_at is null)) || coalesce(public.home_notice_link_json(n.linked_group_page_id), '{}'::jsonb) item
    from public.home_notices n
    join public.home_notice_localizations l on l.notice_id = n.id and l.locale = p_locale
    where n.publication_status = 'published' and n.archived_at is null
      and (p_before is null or (n.pinned, n.published_at, n.id) < (p_before_pinned, p_before, p_before_id))
    order by n.pinned desc, n.published_at desc, n.id desc
    limit p_limit + 1) x;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(e.value order by e.ordinality) from jsonb_array_elements(v_rows) with ordinality e where e.ordinality <= p_limit), '[]'::jsonb),
    'hasMore', jsonb_array_length(v_rows) > p_limit);
end $$;
drop function public.read_public_home_news(public.content_locale,boolean,timestamptz,uuid,integer,uuid);
create or replace function public.list_admin_home_notices(p_actor_app_user_id uuid, p_actor_admin_allowlist_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_active_admin(p_actor_app_user_id, p_actor_admin_allowlist_id, false);
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', n.id, 'slug', n.slug, 'category', n.category, 'publication_status', n.publication_status, 'pinned', n.pinned,
      'published_at', n.published_at, 'archived_at', n.archived_at, 'archive_reason', n.archive_reason,
      'revision', n.revision, 'created_at', n.created_at, 'linked_group_page_id', n.linked_group_page_id,
      'home_notice_localizations', coalesce((select jsonb_agg(jsonb_build_object('locale', l.locale, 'title', l.title, 'body_json', l.body_json) order by l.locale)
        from public.home_notice_localizations l where l.notice_id = n.id), '[]'::jsonb))
    order by n.created_at desc, n.id desc) from public.home_notices n), '[]'::jsonb);
end $$;


drop function public.save_admin_home_news(uuid,uuid,uuid,uuid,integer,text,text,boolean,text,jsonb,text,jsonb,uuid,uuid,text,text,text);
commit;
