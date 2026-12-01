-- LEEYOONMI-FANPAGE-1201: brands on a creator's fan page, a rewarded link click, imported live-commerce broadcasts and the
-- page's YouTube settings.
--
--   creator_brands             the brands a creator runs or hosts, shown inside the fan page
--   creator_brand_clicks       one row per member, brand, link and KST day (clicks counted on it)
--   creator_brand_click_daily  every recorded click per brand, link and KST day, signed out ones included. The signed-out part
--                              is not verified and can be inflated; reports that need people read creator_brand_clicks.
--   creator_commerce_settings  the YouTube switches of one page. A page without a row behaves as before.
--   creator_commerce_broadcasts / creator_commerce_runs
--                              broadcasts read from Clickmate, Naver and Kakao shopping live. Each one is a normal
--                              celebrity_schedules row (kind broadcast), so the calendar needs nothing new.
--
-- record_brand_link_click(actor, creator, brand, link) records the click and pays a signed-in member 5 mileage once per brand
-- per KST day, 5 brands a day, on the same ledger as record_ad_click_reward (dukjil_action_log 'brand_click' + wallet
-- 'dukjil_action'). The caller names the link, never the address, the amount or the limits. A refusal still records the click.
--
-- ingest_live_commerce(creator, platform, complete, error, items) is the only writer of imported broadcasts.
--   identity     (platform, externalId, creator). The same address, or the same brand at the same time on another platform,
--                is one broadcast.
--   hand edits   a schedule whose revision moved away from what the import wrote is left alone ('held').
--   cleanup      only after a complete, non-empty read: an upcoming imported broadcast that is gone is cancelled (and comes
--                back if the source lists it again). A broadcast that already started is never changed by its absence.
-- Rollback: supabase/rollback/20270119000000_creator_brands_commerce.sql
begin;
set local lock_timeout = '5s';

create table public.creator_commerce_settings (
  celebrity_id uuid primary key references public.celebrities(id) on delete cascade,
  youtube_live boolean not null default false,
  youtube_gallery_limit integer not null default 6 check (youtube_gallery_limit between 6 and 50),
  updated_at timestamptz not null default clock_timestamp()
);

create table public.creator_brands (
  id uuid primary key default extensions.gen_random_uuid(),
  celebrity_id uuid not null references public.celebrities(id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 60),
  relationship text not null check (relationship in ('founder', 'operator', 'host')),
  name_ko text not null check (length(btrim(name_ko)) between 1 and 80),
  name_en text not null check (length(btrim(name_en)) between 1 and 80),
  category_ko text not null default '' check (length(category_ko) <= 40),
  category_en text not null default '' check (length(category_en) <= 40),
  summary_ko text not null default '' check (length(summary_ko) <= 1000),
  summary_en text not null default '' check (length(summary_en) <= 1000),
  logo_url text check (logo_url is null or logo_url ~ '^(/images/[A-Za-z0-9_./-]+|https://[^[:space:]]+)$'),
  images jsonb not null default '[]'::jsonb check (jsonb_typeof(images) = 'array' and jsonb_array_length(images) <= 8),
  links jsonb not null check (jsonb_typeof(links) = 'array' and jsonb_array_length(links) between 1 and 8),
  match_keywords text[] not null default '{}',
  position integer not null default 0,
  status public.content_status not null default 'draft',
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique (celebrity_id, slug)
);

-- A link is {key, kind, label, url}: the click names the key, the address always comes from this row.
create function public.creator_brand_links_valid(p_links jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select not exists(select 1 from jsonb_array_elements(p_links) x(v) where
      coalesce(v ->> 'key', '') !~ '^[a-z0-9-]{1,40}$'
      or coalesce(v ->> 'kind', '') not in ('official', 'store', 'instagram', 'youtube', 'live', 'other')
      or length(btrim(coalesce(v ->> 'label', ''))) not between 1 and 60
      or not coalesce(public.fan_web_https_url(v ->> 'url'), false))
    and (select count(distinct v ->> 'key') = count(*) from jsonb_array_elements(p_links) y(v))
$$;
alter table public.creator_brands add constraint creator_brands_links_valid check (public.creator_brand_links_valid(links));

create table public.creator_brand_clicks (
  brand_id uuid not null references public.creator_brands(id) on delete cascade,
  link_key text not null,
  kst_date date not null,
  app_user_id uuid not null references public.app_users(id) on delete cascade,
  clicks integer not null default 1 check (clicks > 0),
  first_clicked_at timestamptz not null default clock_timestamp(),
  last_clicked_at timestamptz not null default clock_timestamp(),
  primary key (brand_id, link_key, kst_date, app_user_id)
);
create index creator_brand_clicks_user_idx on public.creator_brand_clicks(app_user_id);

create table public.creator_brand_click_daily (
  brand_id uuid not null references public.creator_brands(id) on delete cascade,
  link_key text not null,
  kst_date date not null,
  clicks bigint not null default 0 check (clicks >= 0),
  member_clicks bigint not null default 0 check (member_clicks >= 0),
  primary key (brand_id, link_key, kst_date)
);

create table public.creator_commerce_broadcasts (
  celebrity_id uuid not null references public.celebrities(id) on delete cascade,
  platform text not null check (platform in ('clickmate', 'naver', 'kakao')),
  external_id text not null check (length(external_id) between 1 and 200),
  schedule_id uuid not null unique references public.celebrity_schedules(id) on delete cascade,
  schedule_revision integer not null check (schedule_revision > 0),
  brand_id uuid references public.creator_brands(id) on delete set null,
  url text not null check (url ~ '^https://'),
  thumbnail_url text check (thumbnail_url is null or thumbnail_url ~ '^https://'),
  source_hash text not null check (source_hash ~ '^[0-9a-f]{64}$'),
  first_seen_at timestamptz not null default clock_timestamp(),
  last_seen_at timestamptz not null default clock_timestamp(),
  withdrawn_at timestamptz,
  primary key (celebrity_id, platform, external_id)
);
create index creator_commerce_broadcasts_url_idx on public.creator_commerce_broadcasts(celebrity_id, url);

create table public.creator_commerce_runs (
  id uuid primary key default extensions.gen_random_uuid(),
  celebrity_id uuid not null references public.celebrities(id) on delete cascade,
  platform text not null check (platform in ('clickmate', 'naver', 'kakao')),
  ran_at timestamptz not null default clock_timestamp(),
  succeeded boolean not null,
  error_code text check (error_code is null or error_code ~ '^[A-Z][A-Z0-9_]{0,63}$'),
  counts jsonb not null default '{}'::jsonb
);
create index creator_commerce_runs_source_idx on public.creator_commerce_runs(celebrity_id, platform, ran_at desc);

do $$ declare t text; begin
  foreach t in array array['creator_commerce_settings', 'creator_brands', 'creator_brand_clicks', 'creator_brand_click_daily',
      'creator_commerce_broadcasts', 'creator_commerce_runs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public,anon,authenticated,service_role', t);
  end loop;
end $$;

create function public.read_creator_commerce_settings(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('youtubeLive', s.youtube_live, 'youtubeGalleryLimit', s.youtube_gallery_limit)
      from public.creator_commerce_settings s join public.celebrities c on c.id = s.celebrity_id
      where c.slug = p_slug and c.status = 'published' and c.archived_at is null),
    jsonb_build_object('youtubeLive', false, 'youtubeGalleryLimit', 6))
$$;

-- The fan page's brand and broadcast section. A page with neither brands nor a settings row answers empty lists.
create function public.read_creator_commerce(p_slug text, p_locale public.content_locale, p_actor uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  with creator as (
    select c.id from public.celebrities c where c.slug = p_slug and c.status = 'published' and c.archived_at is null),
  brands as (
    select b.* from public.creator_brands b join creator c on c.id = b.celebrity_id where b.status = 'published'),
  paid as (
    select l.target_key from public.dukjil_action_log l
    where p_actor is not null and l.app_user_id = p_actor and l.action_key = 'brand_click' and l.points > 0
      and l.kst_date = public.dukjil_kst_date(public.dukjil_now())),
  broadcasts as (
    select x.platform, x.url, x.thumbnail_url, s.id, s.starts_at, s.ends_at, s.title_ko as title,
      b.slug as brand_slug, case when p_locale = 'ko' then b.name_ko else b.name_en end as brand_name, b.logo_url as brand_logo
    from public.creator_commerce_broadcasts x
    join creator c on c.id = x.celebrity_id
    join public.celebrity_schedules s on s.id = x.schedule_id and s.status = 'published'
    left join brands b on b.id = x.brand_id),
  shaped as (
    select x.starts_at, x.ends_at, jsonb_build_object('id', x.id, 'platform', x.platform, 'title', x.title, 'startsAt', x.starts_at,
      'endsAt', x.ends_at, 'url', x.url, 'thumbnailUrl', x.thumbnail_url, 'brandSlug', x.brand_slug, 'brandName', x.brand_name,
      'brandLogoUrl', x.brand_logo) as item from broadcasts x)
  select jsonb_build_object(
    'youtubeLive', coalesce((select s.youtube_live from public.creator_commerce_settings s join creator c on c.id = s.celebrity_id), false),
    'reward', jsonb_build_object('points', 5, 'dailyLimit', 5,
      'remaining', case when p_actor is null then null else greatest(5 - (select count(*) from paid), 0) end),
    'brands', coalesce((select jsonb_agg(jsonb_build_object('slug', b.slug, 'relationship', b.relationship,
        'name', case when p_locale = 'ko' then b.name_ko else b.name_en end,
        'category', case when p_locale = 'ko' then b.category_ko else b.category_en end,
        'summary', case when p_locale = 'ko' then b.summary_ko else b.summary_en end,
        'logoUrl', b.logo_url, 'images', b.images, 'links', b.links,
        'received', exists(select 1 from paid p where p.target_key = 'brand:' || b.id::text))
        order by b.position, b.slug) from brands b), '[]'::jsonb),
    'upcoming', coalesce((select jsonb_agg(y.item order by y.starts_at) from (
        select * from shaped where ends_at > clock_timestamp() order by starts_at limit 30) y), '[]'::jsonb),
    'past', coalesce((select jsonb_agg(y.item order by y.starts_at desc) from (
        select * from shaped where ends_at <= clock_timestamp() order by starts_at desc limit 30) y), '[]'::jsonb))
$$;

create function public.record_brand_link_click(p_actor uuid, p_slug text, p_brand text, p_link text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  today date := public.dukjil_kst_date(public.dukjil_now());
  v_brand uuid; v_celebrity uuid; v_verification text; v_key text; v_reason text;
  pol public.dukjil_policy_versions; prior public.dukjil_action_log;
  log_id uuid := extensions.gen_random_uuid(); entry uuid;
begin
  if p_slug is null or p_brand is null or p_link is null then raise exception 'GROUP_WALLET_INVALID' using errcode = 'P0001'; end if;
  select b.id, c.id, c.verification into v_brand, v_celebrity, v_verification
    from public.creator_brands b join public.celebrities c on c.id = b.celebrity_id
    where c.slug = p_slug and c.status = 'published' and c.archived_at is null and b.slug = p_brand and b.status = 'published'
      and exists(select 1 from jsonb_array_elements(b.links) x(v) where v ->> 'key' = p_link);
  if v_brand is null then
    return jsonb_build_object('recorded', false, 'points', 0, 'capped', false, 'reason', 'BRAND_NOT_FOUND', 'replayed', false);
  end if;

  insert into public.creator_brand_click_daily as d(brand_id, link_key, kst_date, clicks, member_clicks)
    values (v_brand, p_link, today, 1, case when p_actor is null then 0 else 1 end)
    on conflict (brand_id, link_key, kst_date) do update
      set clicks = d.clicks + 1, member_clicks = d.member_clicks + excluded.member_clicks;
  if p_actor is null then
    return jsonb_build_object('recorded', true, 'points', 0, 'capped', false, 'reason', 'SIGNED_OUT', 'replayed', false);
  end if;
  if not public.dukjil_b3_payable(p_actor) then
    return jsonb_build_object('recorded', true, 'points', 0, 'capped', false, 'reason', 'ACCOUNT_INACTIVE', 'replayed', false);
  end if;
  insert into public.creator_brand_clicks as k(brand_id, link_key, kst_date, app_user_id)
    values (v_brand, p_link, today, p_actor)
    on conflict (brand_id, link_key, kst_date, app_user_id) do update
      set clicks = k.clicks + 1, last_clicked_at = clock_timestamp();

  if public.signup_raffle_referral_excluded(p_actor) then v_reason := 'ACCOUNT_EXCLUDED';
  elsif v_verification <> 'verified' then v_reason := 'PAGE_UNVERIFIED';
  elsif exists(select 1 from public.group_artist_bindings a join public.group_pages g on g.id = a.page_id
      where a.app_user_id = p_actor and g.celebrity_id = v_celebrity) then v_reason := 'SELF_ACTION';
  end if;
  if v_reason is not null then
    return jsonb_build_object('recorded', true, 'points', 0, 'capped', false, 'reason', v_reason, 'replayed', false);
  end if;

  perform public.group_wallet_lock(p_actor);
  v_key := 'brand:' || v_brand::text || ':' || today::text;
  select * into prior from public.dukjil_action_log l where l.app_user_id = p_actor and l.action_key = 'brand_click' and l.source_key = v_key;
  if found then
    return jsonb_build_object('recorded', true, 'points', prior.points, 'capped', prior.capped, 'reason', prior.reason, 'replayed', true);
  end if;
  pol := public.dukjil_active_policy(public.dukjil_now());
  if pol.version is null then
    return jsonb_build_object('recorded', true, 'points', 0, 'capped', false, 'reason', 'POLICY_INACTIVE', 'replayed', false);
  end if;
  if (select count(*) from public.dukjil_action_log l
      where l.app_user_id = p_actor and l.action_key = 'brand_click' and l.kst_date = today and l.points > 0) >= 5 then
    return jsonb_build_object('recorded', true, 'points', 0, 'capped', true, 'reason', 'POINT_CAP', 'replayed', false);
  end if;

  entry := public.group_wallet_post(p_actor, 'fan_point', 5::bigint, 'dukjil_action', log_id);
  -- No celebrity_id: like an ad click it never feeds a creator's activity counts, stamps or grade.
  insert into public.dukjil_action_log(id, app_user_id, celebrity_id, action_key, source_key, request_key, points,
      stamp_id, ledger_id, capped, reason, policy_version, kst_date, target_key)
    values (log_id, p_actor, null, 'brand_click', v_key, log_id, 5, null, entry, false, null, pol.version, today, 'brand:' || v_brand::text);
  return jsonb_build_object('recorded', true, 'points', 5, 'capped', false, 'reason', null, 'replayed', false);
end $$;

create function public.ingest_live_commerce(p_slug text, p_platform text, p_complete boolean, p_error text, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_celebrity uuid; v_item jsonb; v_map public.creator_commerce_broadcasts; v_schedule public.celebrity_schedules;
  v_external text; v_title text; v_start timestamptz; v_end timestamptz; v_url text; v_thumb text; v_brand uuid; v_location text;
  v_hash text; v_id uuid; v_seen text[] := '{}';
  v_created integer := 0; v_updated integer := 0; v_unchanged integer := 0; v_duplicate integer := 0; v_held integer := 0;
  v_cancelled integer := 0; v_counts jsonb;
begin
  if p_platform is null or p_platform not in ('clickmate', 'naver', 'kakao') or p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) > 100 then
    raise exception 'LIVE_COMMERCE_INVALID' using errcode = '22023';
  end if;
  select c.id into v_celebrity from public.celebrities c
    where c.slug = p_slug and c.status = 'published' and c.archived_at is null
      and exists(select 1 from public.creator_commerce_settings s where s.celebrity_id = c.id);
  if v_celebrity is null then raise exception 'LIVE_COMMERCE_SOURCE_NOT_REGISTERED' using errcode = 'P0002'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('live-commerce:' || v_celebrity::text, 0));
  if p_error is not null then
    insert into public.creator_commerce_runs(celebrity_id, platform, succeeded, error_code) values (v_celebrity, p_platform, false, p_error);
    return jsonb_build_object('succeeded', false);
  end if;
  v_location := case p_platform when 'clickmate' then 'Clickmate' when 'naver' then '네이버 쇼핑라이브' else '카카오 쇼핑라이브' end;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_external := v_item ->> 'externalId';
    v_title := btrim(v_item ->> 'title');
    -- The schedule title holds 160 characters; the source's own words are cut, never rewritten.
    v_title := btrim(left(v_title, 160));
    v_start := (v_item ->> 'startsAt')::timestamptz;
    v_end := coalesce((v_item ->> 'endsAt')::timestamptz, v_start + interval '1 hour');
    v_url := v_item ->> 'url';
    v_thumb := v_item ->> 'thumbnailUrl';
    if v_external is null or coalesce(v_title, '') = '' or v_start is null or v_end <= v_start
       or not coalesce(public.fan_web_https_url(v_url), false) then
      raise exception 'LIVE_COMMERCE_INVALID' using errcode = '22023';
    end if;
    v_seen := v_seen || v_external;
    -- The collector may name the brand; otherwise the broadcast title decides by the brand's own keywords.
    select b.id into v_brand from public.creator_brands b where b.celebrity_id = v_celebrity and b.status = 'published'
      and (b.slug = v_item ->> 'brandSlug'
        or exists(select 1 from unnest(b.match_keywords) k where btrim(k) <> '' and position(lower(k) in lower(v_title)) > 0))
      order by (b.slug = v_item ->> 'brandSlug') desc nulls last, b.position, b.slug limit 1;
    v_hash := encode(extensions.digest(concat_ws(E'\x1f', v_title, v_start::text, v_end::text, v_url, coalesce(v_thumb, ''), coalesce(v_brand::text, '')), 'sha256'), 'hex');

    select * into v_map from public.creator_commerce_broadcasts x
      where x.celebrity_id = v_celebrity and x.platform = p_platform and x.external_id = v_external for update;
    if not found then
      if exists(select 1 from public.creator_commerce_broadcasts x join public.celebrity_schedules s on s.id = x.schedule_id
          where x.celebrity_id = v_celebrity and x.withdrawn_at is null
            and ((x.url = v_url and s.starts_at = v_start)
              or (x.platform <> p_platform and v_brand is not null and x.brand_id = v_brand and s.starts_at = v_start))) then
        v_duplicate := v_duplicate + 1;
        continue;
      end if;
      insert into public.celebrity_schedules(celebrity_id, kind, title_ko, title_en, starts_at, ends_at, location, official_source_url,
          status, idempotency_key, request_hash)
        values (v_celebrity, 'broadcast', v_title, v_title, v_start, v_end, v_location, v_url, 'published', extensions.gen_random_uuid(), v_hash)
        returning id into v_id;
      insert into public.creator_commerce_broadcasts(celebrity_id, platform, external_id, schedule_id, schedule_revision, brand_id, url, thumbnail_url, source_hash)
        values (v_celebrity, p_platform, v_external, v_id, 1, v_brand, v_url, v_thumb, v_hash);
      v_created := v_created + 1;
      continue;
    end if;

    select * into v_schedule from public.celebrity_schedules s where s.id = v_map.schedule_id for update;
    update public.creator_commerce_broadcasts x set last_seen_at = clock_timestamp()
      where x.celebrity_id = v_celebrity and x.platform = p_platform and x.external_id = v_external;
    if v_schedule.revision <> v_map.schedule_revision then
      v_held := v_held + 1;
    elsif v_map.source_hash = v_hash and v_map.withdrawn_at is null then
      v_unchanged := v_unchanged + 1;
    else
      update public.celebrity_schedules s set title_ko = v_title, title_en = v_title, starts_at = v_start, ends_at = v_end,
          official_source_url = v_url, status = 'published', revision = s.revision + 1, updated_at = clock_timestamp()
        where s.id = v_map.schedule_id;
      update public.creator_commerce_broadcasts x set schedule_revision = v_schedule.revision + 1, brand_id = v_brand, url = v_url,
          thumbnail_url = v_thumb, source_hash = v_hash, withdrawn_at = null
        where x.celebrity_id = v_celebrity and x.platform = p_platform and x.external_id = v_external;
      v_updated := v_updated + 1;
    end if;
  end loop;

  if p_complete and cardinality(v_seen) > 0 then
    with gone as (
      select x.external_id, x.schedule_id from public.creator_commerce_broadcasts x
        join public.celebrity_schedules s on s.id = x.schedule_id
        where x.celebrity_id = v_celebrity and x.platform = p_platform and x.withdrawn_at is null and not x.external_id = any(v_seen)
          and s.starts_at > clock_timestamp() and s.status = 'published' and s.revision = x.schedule_revision),
    cancelled as (
      update public.celebrity_schedules s set status = 'cancelled', revision = s.revision + 1, updated_at = clock_timestamp()
        from gone g where s.id = g.schedule_id returning s.id, s.revision)
    update public.creator_commerce_broadcasts x set withdrawn_at = clock_timestamp(), schedule_revision = c.revision
      from cancelled c where x.schedule_id = c.id;
    get diagnostics v_cancelled = row_count;
  end if;

  v_counts := jsonb_build_object('received', jsonb_array_length(p_items), 'created', v_created, 'updated', v_updated,
    'unchanged', v_unchanged, 'duplicate', v_duplicate, 'held', v_held, 'cancelled', v_cancelled);
  insert into public.creator_commerce_runs(celebrity_id, platform, succeeded, counts) values (v_celebrity, p_platform, true, v_counts);
  return jsonb_build_object('succeeded', true) || v_counts;
end $$;

revoke all on function public.creator_brand_links_valid(jsonb) from public, anon, authenticated;
grant execute on function public.creator_brand_links_valid(jsonb) to service_role;
revoke all on function public.read_creator_commerce_settings(text) from public, anon, authenticated, service_role;
grant execute on function public.read_creator_commerce_settings(text) to service_role;
revoke all on function public.read_creator_commerce(text, public.content_locale, uuid) from public, anon, authenticated, service_role;
grant execute on function public.read_creator_commerce(text, public.content_locale, uuid) to service_role;
revoke all on function public.record_brand_link_click(uuid, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.record_brand_link_click(uuid, text, text, text) to service_role;
revoke all on function public.ingest_live_commerce(text, text, boolean, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.ingest_live_commerce(text, text, boolean, text, jsonb) to service_role;

do $$ begin
  perform public.b3_owner_access('public.read_creator_commerce_settings(text)', array['celebrities:select', 'creator_commerce_settings:select']);
  perform public.b3_owner_execute('public.read_creator_commerce(text,public.content_locale,uuid)', array['public.dukjil_now()', 'public.dukjil_kst_date(timestamptz)']);
  perform public.b3_owner_access('public.read_creator_commerce(text,public.content_locale,uuid)', array[
    'celebrities:select', 'creator_commerce_settings:select', 'creator_brands:select', 'creator_commerce_broadcasts:select',
    'celebrity_schedules:select', 'dukjil_action_log:select']);
  perform public.b3_owner_execute('public.record_brand_link_click(uuid,text,text,text)', array[
    'public.dukjil_now()', 'public.dukjil_kst_date(timestamptz)', 'public.dukjil_b3_payable(uuid)', 'public.signup_raffle_referral_excluded(uuid)',
    'public.group_wallet_lock(uuid,boolean)', 'public.dukjil_active_policy(timestamptz)', 'public.group_wallet_post(uuid,text,bigint,text,uuid)']);
  perform public.b3_owner_access('public.record_brand_link_click(uuid,text,text,text)', array[
    'celebrities:select', 'creator_brands:select', 'creator_brand_clicks:select,insert,update', 'creator_brand_click_daily:select,insert,update',
    'group_artist_bindings:select', 'group_pages:select', 'dukjil_action_log:select,insert']);
  perform public.b3_owner_access('public.ingest_live_commerce(text,text,boolean,text,jsonb)', array[
    'celebrities:select', 'creator_commerce_settings:select,insert,update', 'creator_brands:select,insert,update',
    'celebrity_schedules:select,insert,update', 'creator_commerce_broadcasts:select,insert,update', 'creator_commerce_runs:select,insert']);
end $$;

notify pgrst, 'reload schema';
commit;
