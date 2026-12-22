-- FLENO-SHOP-MIRROR-1218: a fan page's official online store, mirrored as a product list on the page's '상품' tab.
--
--   brand_shop_sources   one public store list per fan page (platform, store address, list path). Any fan page can have one.
--   brand_shop_products  the products that list showed, in the store's own order. Name and price are the store's own words.
--
-- ingest_brand_shop(source, complete, error, items) is the only writer of products. The web server reads the store itself
-- (POST /api/internal/brand-shop, called by the SNS collector every 6 hours) and hands the whole list here.
--   identity   (source, externalId): the store's own product number.
--   NEW        a product first seen after the source's first complete read (baseline_at). The first read is the store as it
--              already was, so nothing in it is new. read_brand_shop marks it new for 14 days from the day it was first seen.
--   cleanup    only after a complete, non-empty read: a product the list no longer shows is withdrawn (hidden) and comes back
--              if the store lists it again.
--   address    a product address must be on the store's own host. The caller never names the fan page or the store.
-- Rollback: supabase/rollback/20270120275000_brand_shop_products.sql
begin;
set local lock_timeout = '5s';

create table public.brand_shop_sources (
  id uuid primary key default extensions.gen_random_uuid(),
  celebrity_id uuid not null unique references public.celebrities(id) on delete cascade,
  platform text not null check (platform in ('cafe24')),
  store_url text not null check (store_url ~ '^https://[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+/$'),
  list_path text not null check (list_path ~ '^/[A-Za-z0-9/_.-]{0,199}$'),
  active boolean not null default true,
  baseline_at timestamptz,
  last_run_at timestamptz,
  last_success_at timestamptz,
  last_error text check (last_error is null or last_error ~ '^[A-Z][A-Z0-9_]{0,63}$'),
  created_at timestamptz not null default clock_timestamp()
);

create table public.brand_shop_products (
  source_id uuid not null references public.brand_shop_sources(id) on delete cascade,
  external_id text not null check (external_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  name text not null check (length(btrim(name)) between 1 and 300),
  price_text text check (price_text is null or length(btrim(price_text)) between 1 and 60),
  image_url text check (image_url is null or image_url ~ '^https://[^[:space:]]+$'),
  url text not null check (url ~ '^https://[^[:space:]]+$'),
  sold_out boolean not null default false,
  position integer not null check (position >= 0),
  listed_new boolean not null,
  first_seen_at timestamptz not null default clock_timestamp(),
  last_seen_at timestamptz not null default clock_timestamp(),
  withdrawn_at timestamptz,
  primary key (source_id, external_id)
);

do $$ declare t text; begin
  foreach t in array array['brand_shop_sources', 'brand_shop_products'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from public,anon,authenticated,service_role', t);
  end loop;
end $$;

-- The stores the collector reads: active sources of published, live fan pages.
create function public.read_brand_shop_sources() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'platform', s.platform, 'storeUrl', s.store_url, 'listPath', s.list_path)
      order by s.created_at), '[]'::jsonb)
    from public.brand_shop_sources s join public.celebrities c on c.id = s.celebrity_id
    where s.active and c.status = 'published' and c.archived_at is null
$$;

-- The '상품' tab. null when the page has no active store.
create function public.read_brand_shop(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('storeUrl', s.store_url, 'syncedAt', s.last_success_at,
      'products', coalesce((select jsonb_agg(jsonb_build_object('id', p.external_id, 'name', p.name, 'price', p.price_text,
          'imageUrl', p.image_url, 'url', p.url, 'soldOut', p.sold_out,
          'isNew', p.listed_new and p.first_seen_at > clock_timestamp() - interval '14 days')
          order by p.position, p.external_id)
        from (select * from public.brand_shop_products x where x.source_id = s.id and x.withdrawn_at is null
          order by x.position, x.external_id limit 200) p), '[]'::jsonb))
    from public.brand_shop_sources s join public.celebrities c on c.id = s.celebrity_id
    where c.slug = p_slug and c.status = 'published' and c.archived_at is null and s.active
$$;

create function public.ingest_brand_shop(p_source uuid, p_complete boolean, p_error text, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_source public.brand_shop_sources; v_item jsonb; v_old public.brand_shop_products; v_seen text[] := '{}';
  v_external text; v_name text; v_price text; v_image text; v_url text; v_sold boolean; v_position integer := 0;
  v_created integer := 0; v_updated integer := 0; v_unchanged integer := 0; v_withdrawn integer := 0;
begin
  select * into v_source from public.brand_shop_sources s where s.id = p_source and s.active for update;
  if not found then raise exception 'BRAND_SHOP_SOURCE_NOT_REGISTERED' using errcode = 'P0002'; end if;
  if p_error is not null then
    if p_error !~ '^[A-Z][A-Z0-9_]{0,63}$' then raise exception 'BRAND_SHOP_INVALID' using errcode = '22023'; end if;
    update public.brand_shop_sources s set last_run_at = clock_timestamp(), last_error = p_error where s.id = p_source;
    return jsonb_build_object('succeeded', false);
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 500 then
    raise exception 'BRAND_SHOP_INVALID' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_external := v_item ->> 'externalId';
    v_name := btrim(v_item ->> 'name');
    v_price := nullif(btrim(coalesce(v_item ->> 'price', '')), '');
    v_image := v_item ->> 'imageUrl';
    v_url := v_item ->> 'url';
    v_sold := coalesce((v_item ->> 'soldOut')::boolean, false);
    if coalesce(v_external, '') !~ '^[A-Za-z0-9_-]{1,64}$' or coalesce(v_name, '') = '' or length(v_name) > 300
       or length(coalesce(v_price, '')) > 60 or v_external = any(v_seen)
       or not coalesce(public.fan_web_https_url(v_url), false) or not starts_with(v_url, v_source.store_url)
       or (v_image is not null and not coalesce(public.fan_web_https_url(v_image), false)) then
      raise exception 'BRAND_SHOP_INVALID' using errcode = '22023';
    end if;
    v_seen := v_seen || v_external;

    select * into v_old from public.brand_shop_products p where p.source_id = p_source and p.external_id = v_external for update;
    if not found then
      insert into public.brand_shop_products(source_id, external_id, name, price_text, image_url, url, sold_out, position, listed_new)
        values (p_source, v_external, v_name, v_price, v_image, v_url, v_sold, v_position, v_source.baseline_at is not null);
      v_created := v_created + 1;
    elsif v_old.name = v_name and v_old.price_text is not distinct from v_price and v_old.image_url is not distinct from v_image
       and v_old.url = v_url and v_old.sold_out = v_sold and v_old.position = v_position and v_old.withdrawn_at is null then
      update public.brand_shop_products p set last_seen_at = clock_timestamp() where p.source_id = p_source and p.external_id = v_external;
      v_unchanged := v_unchanged + 1;
    else
      update public.brand_shop_products p set name = v_name, price_text = v_price, image_url = v_image, url = v_url, sold_out = v_sold,
          position = v_position, last_seen_at = clock_timestamp(), withdrawn_at = null
        where p.source_id = p_source and p.external_id = v_external;
      v_updated := v_updated + 1;
    end if;
    v_position := v_position + 1;
  end loop;

  if p_complete and cardinality(v_seen) > 0 then
    update public.brand_shop_products p set withdrawn_at = clock_timestamp()
      where p.source_id = p_source and p.withdrawn_at is null and not p.external_id = any(v_seen);
    get diagnostics v_withdrawn = row_count;
  end if;
  update public.brand_shop_sources s set last_run_at = clock_timestamp(), last_success_at = clock_timestamp(), last_error = null,
      baseline_at = coalesce(s.baseline_at, case when p_complete and cardinality(v_seen) > 0 then clock_timestamp() end)
    where s.id = p_source;
  return jsonb_build_object('succeeded', true, 'received', jsonb_array_length(p_items), 'created', v_created, 'updated', v_updated,
    'unchanged', v_unchanged, 'withdrawn', v_withdrawn);
end $$;

revoke all on function public.read_brand_shop_sources() from public, anon, authenticated, service_role;
grant execute on function public.read_brand_shop_sources() to service_role;
revoke all on function public.read_brand_shop(text) from public, anon, authenticated, service_role;
grant execute on function public.read_brand_shop(text) to service_role;
revoke all on function public.ingest_brand_shop(uuid, boolean, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.ingest_brand_shop(uuid, boolean, text, jsonb) to service_role;

-- FLENO's official store (Cafe24, robots.txt allows /category/). Registered only where the fleno fan page already exists;
-- elsewhere this is a no-op and the same statement registers it later.
insert into public.brand_shop_sources(celebrity_id, platform, store_url, list_path)
  select c.id, 'cafe24', 'https://fleno.co.kr/', '/category/shop/24/' from public.celebrities c where c.slug = 'fleno'
  on conflict (celebrity_id) do nothing;

notify pgrst, 'reload schema';
commit;
