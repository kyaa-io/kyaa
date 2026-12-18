-- FLENO-SHOP-MIRROR-1218: store mirror import, NEW marking, withdrawal and permissions. Runs in one transaction and rolls back.
-- Needs 20270120275000_brand_shop_products.sql and one published fan page.
\set ON_ERROR_STOP on
begin;

create function pg_temp.expect_error(statement text, expected text) returns void
language plpgsql as $$
declare caught boolean := false;
begin
  begin execute statement;
  exception when others then
    if position(expected in sqlerrm) = 0 then raise exception 'Unexpected error %, wanted %', sqlerrm, expected; end if;
    caught := true;
  end;
  if not caught then raise exception 'Expected error was not raised: %', expected; end if;
end $$;

create temp table shop_test as
  select c.id as celebrity_id, c.slug from public.celebrities c
  where c.status = 'published' and c.archived_at is null
    and not exists(select 1 from public.brand_shop_sources s where s.celebrity_id = c.id)
  order by c.slug limit 1;
do $$ begin if (select count(*) from shop_test) <> 1 then raise exception 'no published fan page to test with'; end if; end $$;

insert into public.brand_shop_sources(id, celebrity_id, platform, store_url, list_path)
  select 'b0000000-0000-4000-8000-000000000001', celebrity_id, 'cafe24', 'https://shop.example.com/', '/category/shop/24/' from shop_test;

create function pg_temp.item(p_id text, p_name text, p_price text default '49,000원', p_sold boolean default false) returns jsonb
language sql immutable as $$
  select jsonb_build_object('externalId', p_id, 'name', p_name, 'price', p_price, 'soldOut', p_sold,
    'imageUrl', 'https://shop.example.com/web/product/medium/202412/' || p_id || '.jpg',
    'url', 'https://shop.example.com/product/item-' || p_id || '/' || p_id || '/')
$$;

-- The collector sees the source; the page reads nothing yet.
do $$ begin
  if not (public.read_brand_shop_sources() @> jsonb_build_array(jsonb_build_object('id', 'b0000000-0000-4000-8000-000000000001', 'platform', 'cafe24'))) then
    raise exception 'source not listed: %', public.read_brand_shop_sources(); end if;
  if jsonb_array_length(public.read_brand_shop((select slug from shop_test)) -> 'products') <> 0 then raise exception 'products before import'; end if;
end $$;

-- 1. The first complete read is the baseline: nothing in it is new.
do $$ declare r jsonb; v jsonb; begin
  r := public.ingest_brand_shop('b0000000-0000-4000-8000-000000000001', true, null, jsonb_build_array(pg_temp.item('106', 'WOOL JACKET - BLACK', '765,000원'), pg_temp.item('105', 'FLARE SLACKS -  BROWN')));
  if r <> '{"succeeded":true,"received":2,"created":2,"updated":0,"unchanged":0,"withdrawn":0}'::jsonb then raise exception 'baseline %', r; end if;
  v := public.read_brand_shop((select slug from shop_test));
  if v ->> 'storeUrl' <> 'https://shop.example.com/' or v ->> 'syncedAt' is null then raise exception 'source fields %', v; end if;
  if (select array_agg(x ->> 'id' order by ord) from jsonb_array_elements(v -> 'products') with ordinality t(x, ord)) <> array['106', '105'] then raise exception 'order %', v; end if;
  if exists(select 1 from jsonb_array_elements(v -> 'products') x where (x ->> 'isNew')::boolean) then raise exception 'baseline marked new %', v; end if;
  if v -> 'products' -> 1 ->> 'name' <> 'FLARE SLACKS -  BROWN' or v -> 'products' -> 0 ->> 'price' <> '765,000원' then raise exception 'source words changed %', v; end if;
end $$;

-- 2. A product listed after the baseline is new; the same read again changes nothing.
do $$ declare r jsonb; v jsonb; items jsonb := jsonb_build_array(pg_temp.item('107', 'NEW KNIT', '189,000원'), pg_temp.item('106', 'WOOL JACKET - BLACK', '765,000원'), pg_temp.item('105', 'FLARE SLACKS -  BROWN', '49,000원', true)); begin
  r := public.ingest_brand_shop('b0000000-0000-4000-8000-000000000001', true, null, items);
  if r <> '{"succeeded":true,"received":3,"created":1,"updated":2,"unchanged":0,"withdrawn":0}'::jsonb then raise exception 'second read %', r; end if;
  r := public.ingest_brand_shop('b0000000-0000-4000-8000-000000000001', true, null, items);
  if r <> '{"succeeded":true,"received":3,"created":0,"updated":0,"unchanged":3,"withdrawn":0}'::jsonb then raise exception 'same read %', r; end if;
  v := public.read_brand_shop((select slug from shop_test));
  if v -> 'products' -> 0 ->> 'id' <> '107' or not (v -> 'products' -> 0 ->> 'isNew')::boolean then raise exception 'new product %', v; end if;
  if not (v -> 'products' -> 2 ->> 'soldOut')::boolean then raise exception 'sold out %', v; end if;
end $$;

-- 3. NEW lasts 14 days from the first sight.
update public.brand_shop_products set first_seen_at = clock_timestamp() - interval '15 days' where external_id = '107' and source_id = 'b0000000-0000-4000-8000-000000000001';
do $$ begin
  if (public.read_brand_shop((select slug from shop_test)) -> 'products' -> 0 ->> 'isNew')::boolean then raise exception 'new after 14 days'; end if;
end $$;

-- 4. A partial read never withdraws; a complete read withdraws what is gone, and the store listing it again brings it back.
do $$ declare r jsonb; begin
  r := public.ingest_brand_shop('b0000000-0000-4000-8000-000000000001', false, null, jsonb_build_array(pg_temp.item('107', 'NEW KNIT', '189,000원')));
  if (r ->> 'withdrawn')::int <> 0 then raise exception 'partial withdrew %', r; end if;
  r := public.ingest_brand_shop('b0000000-0000-4000-8000-000000000001', true, null, jsonb_build_array(pg_temp.item('107', 'NEW KNIT', '189,000원'), pg_temp.item('106', 'WOOL JACKET - BLACK', '765,000원')));
  if (r ->> 'withdrawn')::int <> 1 then raise exception 'complete read %', r; end if;
  if jsonb_array_length(public.read_brand_shop((select slug from shop_test)) -> 'products') <> 2 then raise exception 'withdrawn still shown'; end if;
  r := public.ingest_brand_shop('b0000000-0000-4000-8000-000000000001', true, null, jsonb_build_array(pg_temp.item('107', 'NEW KNIT', '189,000원'), pg_temp.item('106', 'WOOL JACKET - BLACK', '765,000원'), pg_temp.item('105', 'FLARE SLACKS -  BROWN')));
  if (r ->> 'updated')::int <> 1 or jsonb_array_length(public.read_brand_shop((select slug from shop_test)) -> 'products') <> 3 then raise exception 'came back %', r; end if;
  -- An empty complete read (the store answered nothing) withdraws nothing.
  r := public.ingest_brand_shop('b0000000-0000-4000-8000-000000000001', true, null, '[]'::jsonb);
  if (r ->> 'withdrawn')::int <> 0 or jsonb_array_length(public.read_brand_shop((select slug from shop_test)) -> 'products') <> 3 then raise exception 'empty read withdrew %', r; end if;
end $$;

-- 5. A failed read is recorded and keeps the products; bad input is refused whole.
do $$ declare r jsonb; begin
  r := public.ingest_brand_shop('b0000000-0000-4000-8000-000000000001', false, 'SOURCE_HTTP_503', '[]'::jsonb);
  if r <> '{"succeeded":false}'::jsonb or (select last_error from public.brand_shop_sources where id = 'b0000000-0000-4000-8000-000000000001') <> 'SOURCE_HTTP_503' then raise exception 'failure %', r; end if;
  if jsonb_array_length(public.read_brand_shop((select slug from shop_test)) -> 'products') <> 3 then raise exception 'failure hid products'; end if;
end $$;
select pg_temp.expect_error($$select public.ingest_brand_shop('b0000000-0000-4000-8000-000000000001', true, null, jsonb_build_array(jsonb_set(pg_temp.item('108', 'X'), '{url}', '"https://evil.example/product/x/108/"')))$$, 'BRAND_SHOP_INVALID');
select pg_temp.expect_error($$select public.ingest_brand_shop('b0000000-0000-4000-8000-000000000001', true, null, jsonb_build_array(jsonb_set(pg_temp.item('108', 'X'), '{url}', '"https://shop.example.com.evil.example/x"')))$$, 'BRAND_SHOP_INVALID');
select pg_temp.expect_error($$select public.ingest_brand_shop('b0000000-0000-4000-8000-000000000001', true, null, jsonb_build_array(pg_temp.item('108', 'X'), pg_temp.item('108', 'Y')))$$, 'BRAND_SHOP_INVALID');
select pg_temp.expect_error($$select public.ingest_brand_shop('b0000000-0000-4000-8000-000000000001', true, null, jsonb_build_array(pg_temp.item('../1', 'X')))$$, 'BRAND_SHOP_INVALID');
select pg_temp.expect_error($$select public.ingest_brand_shop('b0000000-0000-4000-8000-000000000001', false, 'bad code', '[]')$$, 'BRAND_SHOP_INVALID');
select pg_temp.expect_error($$select public.ingest_brand_shop('b0000000-0000-4000-8000-0000000000ff', true, null, '[]')$$, 'BRAND_SHOP_SOURCE_NOT_REGISTERED');

-- 6. A switched-off source is neither read nor shown.
update public.brand_shop_sources set active = false where id = 'b0000000-0000-4000-8000-000000000001';
do $$ begin
  if public.read_brand_shop((select slug from shop_test)) is not null then raise exception 'inactive shown'; end if;
  if public.read_brand_shop_sources() @> jsonb_build_array(jsonb_build_object('id', 'b0000000-0000-4000-8000-000000000001')) then raise exception 'inactive listed'; end if;
end $$;
select pg_temp.expect_error($$select public.ingest_brand_shop('b0000000-0000-4000-8000-000000000001', true, null, '[]')$$, 'BRAND_SHOP_SOURCE_NOT_REGISTERED');

-- 7. Only the server role may call these; nobody reads the tables directly.
do $$ declare f text; r text; begin
  foreach f in array array['public.read_brand_shop_sources()', 'public.read_brand_shop(text)', 'public.ingest_brand_shop(uuid,boolean,text,jsonb)'] loop
    foreach r in array array['anon', 'authenticated'] loop
      if has_function_privilege(r, f, 'execute') then raise exception '% can execute %', r, f; end if;
    end loop;
    if not has_function_privilege('service_role', f, 'execute') then raise exception 'service_role cannot execute %', f; end if;
  end loop;
  foreach f in array array['public.brand_shop_sources', 'public.brand_shop_products'] loop
    foreach r in array array['anon', 'authenticated', 'service_role'] loop
      if has_table_privilege(r, f, 'select') then raise exception '% can read %', r, f; end if;
    end loop;
  end loop;
end $$;

rollback;
