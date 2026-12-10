begin;
set local lock_timeout = '5s';
alter table public.home_notices
  drop constraint home_notices_category_check,
  add constraint home_notices_category_check check (category in ('guide','creator','event','update','news')),
  add column news_creator_id uuid references public.celebrities(id) on delete set null,
  add column source_title text,
  add column source_name text,
  add column source_url text,
  add constraint home_news_metadata check (
    (category = 'news' or news_creator_id is null) and
    (category <> 'news' or linked_group_page_id is null) and
    (num_nonnulls(source_title, source_name, source_url) = 0 or
      (category = 'news' and num_nonnulls(source_title, source_name, source_url) = 3
       and length(trim(source_title)) > 0 and length(trim(source_name)) > 0
       and source_url ~ '^https?://[^/[:space:]]+(/[^[:space:]]*)?$'))
  );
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
    where n.category <> 'news' and n.publication_status = 'published' and n.archived_at is null
      and (p_before is null or (n.pinned, n.published_at, n.id) < (p_before_pinned, p_before, p_before_id))
    order by n.pinned desc, n.published_at desc, n.id desc
    limit p_limit + 1) x;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(e.value order by e.ordinality) from jsonb_array_elements(v_rows) with ordinality e where e.ordinality <= p_limit), '[]'::jsonb),
    'hasMore', jsonb_array_length(v_rows) > p_limit);
end $$;
create or replace function public.read_public_home_news(
  p_locale public.content_locale,
  p_before_pinned boolean default null,
  p_before timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 20,
  p_creator_id uuid default null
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
    where n.category = 'news' and (p_creator_id is null or n.news_creator_id = p_creator_id) and n.publication_status = 'published' and n.archived_at is null
      and (p_before is null or (n.pinned, n.published_at, n.id) < (p_before_pinned, p_before, p_before_id))
    order by n.pinned desc, n.published_at desc, n.id desc
    limit p_limit + 1) x;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(e.value order by e.ordinality) from jsonb_array_elements(v_rows) with ordinality e where e.ordinality <= p_limit), '[]'::jsonb),
    'hasMore', jsonb_array_length(v_rows) > p_limit);
end $$;
revoke all on function public.read_public_home_news(public.content_locale,boolean,timestamptz,uuid,integer,uuid) from public, anon, authenticated;
grant execute on function public.read_public_home_news(public.content_locale,boolean,timestamptz,uuid,integer,uuid) to service_role;
create function public.save_admin_home_news(
  p_actor_app_user_id uuid,
  p_actor_admin_allowlist_id uuid,
  p_correlation_id uuid,
  p_notice_id uuid,
  p_expected_revision integer,
  p_slug text,
  p_category text,
  p_pinned boolean,
  p_title_ko text,
  p_body_ko jsonb,
  p_title_en text,
  p_body_en jsonb,
  p_linked_group_page_id uuid, p_creator_page_id uuid, p_source_title text, p_source_name text, p_source_url text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_creator uuid;
begin
  perform public.assert_active_admin(p_actor_app_user_id, p_actor_admin_allowlist_id, true);
  if p_category <> 'news' or p_linked_group_page_id is not null then
    raise exception 'invalid news category or destination' using errcode = '22023';
  end if;
  if p_creator_page_id is not null then
    select g.celebrity_id into v_creator from public.group_pages g
      where g.id = p_creator_page_id and public.home_notice_link_target_ok(g.id);
    if not found then raise exception 'HOME_NOTICE_LINK_INVALID' using errcode = '22023'; end if;
  end if;
  v_id := public.save_admin_home_notice(p_actor_app_user_id, p_actor_admin_allowlist_id, p_correlation_id,
    p_notice_id, p_expected_revision, p_slug, p_category, p_pinned, p_title_ko, p_body_ko, p_title_en, p_body_en, null);
  update public.home_notices set news_creator_id = v_creator, source_title = p_source_title,
    source_name = p_source_name, source_url = p_source_url where id = v_id;
  return v_id;
end $$;
create or replace function public.list_admin_home_notices(p_actor_app_user_id uuid, p_actor_admin_allowlist_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_active_admin(p_actor_app_user_id, p_actor_admin_allowlist_id, false);
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', n.id, 'slug', n.slug, 'category', n.category, 'publication_status', n.publication_status, 'pinned', n.pinned,
      'published_at', n.published_at, 'archived_at', n.archived_at, 'archive_reason', n.archive_reason,
      'revision', n.revision, 'created_at', n.created_at, 'linked_group_page_id', n.linked_group_page_id,
      'source_title', n.source_title, 'source_name', n.source_name, 'source_url', n.source_url,
      'creator_page_id', (select g.id from public.group_pages g where g.celebrity_id = n.news_creator_id and public.home_notice_link_target_ok(g.id) order by g.id limit 1),
      'home_notice_localizations', coalesce((select jsonb_agg(jsonb_build_object('locale', l.locale, 'title', l.title, 'body_json', l.body_json) order by l.locale)
        from public.home_notice_localizations l where l.notice_id = n.id), '[]'::jsonb))
    order by n.created_at desc, n.id desc) from public.home_notices n), '[]'::jsonb);
end $$;


revoke all on function public.save_admin_home_news(uuid,uuid,uuid,uuid,integer,text,text,boolean,text,jsonb,text,jsonb,uuid,uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.save_admin_home_news(uuid,uuid,uuid,uuid,integer,text,text,boolean,text,jsonb,text,jsonb,uuid,uuid,text,text,text) to service_role;
commit;
