-- Kyaa Lifestyle step 1: what the creator wore, ate, used and visited in an official post.
-- A separate table, never the collected caption or photos (docs/operations/source-only-content.md): the notice
-- localizations stay exactly as the collector wrote them. A fan reads an item only when the notice is readable
-- by that fan (same gate as read_fan_notice), the item is public, and a creator confirmation is recorded.
begin;
set local lock_timeout='5s';

create table public.notice_items (
  id uuid primary key default gen_random_uuid(),
  notice_id uuid not null references public.celebrity_notices(id) on delete restrict,
  category text not null check (category in ('fashion','food','beauty','place')),
  brand text check (brand is null or length(btrim(brand)) between 1 and 80),
  name text not null check (length(btrim(name)) between 1 and 120),
  price_band text check (price_band is null or length(btrim(price_band)) between 1 and 40),
  link_url text check (link_url is null or (link_url ~ '^https://[^[:space:]]+$' and length(link_url) <= 500)),
  comment text check (comment is null or length(btrim(comment)) between 1 and 300),
  -- place only
  region text check (region is null or length(btrim(region)) between 1 and 40),
  address text check (address is null or length(btrim(address)) between 1 and 160),
  hours text check (hours is null or length(btrim(hours)) between 1 and 120),
  access_note text check (access_note is null or length(btrim(access_note)) between 1 and 160),
  lat numeric(8,6) check (lat is null or lat between -90 and 90),
  lng numeric(9,6) check (lng is null or lng between -180 and 180),
  -- step 2 (pins on the photo); empty in step 1
  media_key text check (media_key is null or length(media_key) <= 80),
  pin_x numeric(5,2) check (pin_x is null or pin_x between 0 and 100),
  pin_y numeric(5,2) check (pin_y is null or pin_y between 0 and 100),
  is_public boolean not null default false,
  is_ad boolean not null default false,
  sort_order integer not null default 0 check (sort_order between 0 and 999),
  creator_confirmed_at timestamptz,
  creator_confirmed_note text check (creator_confirmed_note is null or length(creator_confirmed_note) <= 200),
  updated_by_kind text not null default 'kyaa' check (updated_by_kind in ('kyaa','creator')),
  updated_by_app_user_id uuid references public.app_users(id),
  updated_by_admin_allowlist_id uuid,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check (not is_public or creator_confirmed_at is not null),
  check (category = 'place' or (region is null and address is null and hours is null and access_note is null and lat is null and lng is null)),
  check ((lat is null) = (lng is null)),
  check ((pin_x is null) = (pin_y is null))
);
create index notice_items_by_notice on public.notice_items(notice_id, sort_order, created_at);

-- Before and after of every save, so an edit can be undone later (step 2).
create table public.notice_item_revisions (
  id bigint generated always as identity primary key,
  notice_id uuid not null references public.celebrity_notices(id) on delete restrict,
  changed_by_kind text not null check (changed_by_kind in ('kyaa','creator')),
  changed_by_app_user_id uuid references public.app_users(id),
  correlation_id uuid,
  before_items jsonb not null check (jsonb_typeof(before_items) = 'array'),
  after_items jsonb not null check (jsonb_typeof(after_items) = 'array'),
  changed_at timestamptz not null default clock_timestamp()
);
create index notice_item_revisions_by_notice on public.notice_item_revisions(notice_id, changed_at desc);

alter table public.notice_items enable row level security;
alter table public.notice_items force row level security;
alter table public.notice_item_revisions enable row level security;
alter table public.notice_item_revisions force row level security;
revoke all on table public.notice_items, public.notice_item_revisions from public, anon, authenticated;

create function public.notice_item_json(i public.notice_items, p_admin boolean)
returns jsonb language sql immutable set search_path='' as $$
  select jsonb_build_object('id',i.id,'category',i.category,'brand',i.brand,'name',i.name,'priceBand',i.price_band,
    'linkUrl',i.link_url,'comment',i.comment,'region',i.region,'address',i.address,'hours',i.hours,'accessNote',i.access_note,
    'lat',i.lat,'lng',i.lng,'isAd',i.is_ad,'sortOrder',i.sort_order)
    || case when p_admin then jsonb_build_object('isPublic',i.is_public,'creatorConfirmed',i.creator_confirmed_at is not null,
      'creatorConfirmedNote',i.creator_confirmed_note,'updatedAt',i.updated_at) else '{}'::jsonb end
$$;

-- The fan read. null = the fan may not read the notice (the same answer as an unknown notice).
create function public.read_notice_items(p_app_user_id uuid, p_slug text, p_notice_slug text, p_locale public.content_locale default 'ko')
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_notice uuid;
  v_items jsonb;
  v_edit record;
  v_source record;
begin
  select n.id into v_notice from public.celebrity_notices n join public.celebrities c on c.id = n.celebrity_id
    where c.slug = p_slug and n.slug = p_notice_slug
      and public.fan_web_content_target(p_app_user_id, 'notice', n.id, p_locale) is not null;
  if v_notice is null then return null; end if;
  select coalesce(jsonb_agg(public.notice_item_json(i, false) order by i.sort_order, i.created_at), '[]'::jsonb) into v_items
    from public.notice_items i where i.notice_id = v_notice and i.is_public and i.creator_confirmed_at is not null;
  select r.changed_at, r.changed_by_kind into v_edit from public.notice_item_revisions r
    where r.notice_id = v_notice order by r.changed_at desc, r.id desc limit 1;
  select s.source_url, s.platform into v_source from public.sns_ingest_posts s where s.notice_id = v_notice;
  return jsonb_build_object('items', v_items,
    'editedAt', case when jsonb_array_length(v_items) > 0 then v_edit.changed_at end,
    'editedByKind', case when jsonb_array_length(v_items) > 0 then v_edit.changed_by_kind end,
    'sourceUrl', v_source.source_url, 'sourcePlatform', v_source.platform);
end $$;

-- The admin read: every item, public or not.
create function public.read_admin_notice_items(p_actor_app_user_id uuid, p_actor_admin_allowlist_id uuid, p_celebrity_id uuid, p_notice_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform public.assert_channel_reader(p_actor_app_user_id, p_actor_admin_allowlist_id, p_celebrity_id);
  if not exists (select 1 from public.celebrity_notices where id = p_notice_id and celebrity_id = p_celebrity_id) then
    raise exception 'NOTICE_ITEMS_NOT_FOUND' using errcode = 'P0002';
  end if;
  return jsonb_build_object('items', (select coalesce(jsonb_agg(public.notice_item_json(i, true) order by i.sort_order, i.created_at), '[]'::jsonb)
    from public.notice_items i where i.notice_id = p_notice_id));
end $$;

-- Replace the list of one notice: rows with an id are updated, rows without are added, rows left out are removed.
-- A row can be public only with a creator confirmation (a note is kept with it).
create function public.save_notice_items(p_actor_app_user_id uuid, p_actor_admin_allowlist_id uuid, p_correlation_id uuid,
  p_celebrity_id uuid, p_notice_id uuid, p_items jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_before jsonb;
  v_after jsonb;
  v_keep uuid[] := '{}';
  v_row jsonb;
  v_position integer := 0;
  v_id uuid;
  v_existing public.notice_items;
  v_confirmed boolean;
  v_public boolean;
  v_category text;
begin
  perform public.fan_web_lock_active_user(p_actor_app_user_id);
  perform public.assert_channel_writer(p_actor_app_user_id, p_actor_admin_allowlist_id, p_celebrity_id);
  perform 1 from public.celebrity_notices where id = p_notice_id and celebrity_id = p_celebrity_id for update;
  if not found then raise exception 'NOTICE_ITEMS_NOT_FOUND' using errcode = 'P0002'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 30 then
    raise exception 'NOTICE_ITEMS_INVALID' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(public.notice_item_json(i, true) order by i.sort_order, i.created_at), '[]'::jsonb) into v_before
    from public.notice_items i where i.notice_id = p_notice_id;
  for v_row in select value from jsonb_array_elements(p_items) loop
    v_category := v_row->>'category';
    v_confirmed := coalesce((v_row->>'creatorConfirmed')::boolean, false);
    v_public := coalesce((v_row->>'isPublic')::boolean, false);
    if v_public and not v_confirmed then raise exception 'NOTICE_ITEM_CONFIRMATION_REQUIRED' using errcode = '22023'; end if;
    v_id := nullif(v_row->>'id', '')::uuid;
    if v_id is not null then
      select * into v_existing from public.notice_items where id = v_id and notice_id = p_notice_id for update;
      if not found then raise exception 'NOTICE_ITEMS_INVALID' using errcode = '22023'; end if;
      update public.notice_items set category = v_category,
        brand = nullif(btrim(v_row->>'brand'), ''), name = btrim(v_row->>'name'), price_band = nullif(btrim(v_row->>'priceBand'), ''),
        link_url = nullif(btrim(v_row->>'linkUrl'), ''), comment = nullif(btrim(v_row->>'comment'), ''),
        region = nullif(btrim(v_row->>'region'), ''), address = nullif(btrim(v_row->>'address'), ''), hours = nullif(btrim(v_row->>'hours'), ''),
        access_note = nullif(btrim(v_row->>'accessNote'), ''), lat = nullif(v_row->>'lat', '')::numeric, lng = nullif(v_row->>'lng', '')::numeric,
        is_public = v_public, is_ad = coalesce((v_row->>'isAd')::boolean, false), sort_order = v_position,
        creator_confirmed_at = case when v_confirmed then coalesce(v_existing.creator_confirmed_at, clock_timestamp()) end,
        creator_confirmed_note = case when v_confirmed then nullif(btrim(v_row->>'creatorConfirmedNote'), '') end,
        updated_by_kind = 'kyaa', updated_by_app_user_id = p_actor_app_user_id, updated_by_admin_allowlist_id = p_actor_admin_allowlist_id,
        updated_at = clock_timestamp()
        where id = v_id;
    else
      insert into public.notice_items(notice_id, category, brand, name, price_band, link_url, comment, region, address, hours, access_note, lat, lng,
        is_public, is_ad, sort_order, creator_confirmed_at, creator_confirmed_note, updated_by_kind, updated_by_app_user_id, updated_by_admin_allowlist_id)
      values (p_notice_id, v_category, nullif(btrim(v_row->>'brand'), ''), btrim(v_row->>'name'), nullif(btrim(v_row->>'priceBand'), ''),
        nullif(btrim(v_row->>'linkUrl'), ''), nullif(btrim(v_row->>'comment'), ''), nullif(btrim(v_row->>'region'), ''), nullif(btrim(v_row->>'address'), ''),
        nullif(btrim(v_row->>'hours'), ''), nullif(btrim(v_row->>'accessNote'), ''), nullif(v_row->>'lat', '')::numeric, nullif(v_row->>'lng', '')::numeric,
        v_public, coalesce((v_row->>'isAd')::boolean, false), v_position,
        case when v_confirmed then clock_timestamp() end, case when v_confirmed then nullif(btrim(v_row->>'creatorConfirmedNote'), '') end,
        'kyaa', p_actor_app_user_id, p_actor_admin_allowlist_id)
      returning id into v_id;
    end if;
    v_keep := v_keep || v_id;
    v_position := v_position + 1;
  end loop;
  delete from public.notice_items where notice_id = p_notice_id and not (id = any(v_keep));
  select coalesce(jsonb_agg(public.notice_item_json(i, true) order by i.sort_order, i.created_at), '[]'::jsonb) into v_after
    from public.notice_items i where i.notice_id = p_notice_id;
  insert into public.notice_item_revisions(notice_id, changed_by_kind, changed_by_app_user_id, correlation_id, before_items, after_items)
    values (p_notice_id, 'kyaa', p_actor_app_user_id, p_correlation_id, v_before, v_after);
  insert into public.audit_logs(actor_app_user_id, actor_admin_allowlist_id, action, entity_type, entity_id, correlation_id, before_after_summary)
    values (p_actor_app_user_id, p_actor_admin_allowlist_id, 'notice.items.saved', 'celebrity_notice', p_notice_id::text, p_correlation_id,
      jsonb_build_object('before', jsonb_array_length(v_before), 'after', jsonb_array_length(v_after)));
  return jsonb_build_object('items', v_after);
end $$;

revoke all on function public.notice_item_json(public.notice_items, boolean) from public, anon, authenticated;
revoke all on function public.read_notice_items(uuid, text, text, public.content_locale) from public, anon, authenticated;
revoke all on function public.read_admin_notice_items(uuid, uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.save_notice_items(uuid, uuid, uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.notice_item_json(public.notice_items, boolean) to service_role;
grant execute on function public.read_notice_items(uuid, text, text, public.content_locale) to service_role;
grant execute on function public.read_admin_notice_items(uuid, uuid, uuid, uuid) to service_role;
grant execute on function public.save_notice_items(uuid, uuid, uuid, uuid, uuid, jsonb) to service_role;

notify pgrst, 'reload schema';
commit;
