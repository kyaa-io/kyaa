\set ON_ERROR_STOP on
-- Run after 20270117300000_ad_measurement_all_slots.sql. Everything is rolled back.
begin;

-- One anonymous ad event through the same function the web calls. Returns 'stored' or the database's refusal.
create function pg_temp.send(event text, session text, properties jsonb, at timestamptz default statement_timestamp()) returns text
language plpgsql as $$
begin
  perform public.record_product_event_v1(1::smallint, event, null, repeat(session, 64), null, null, null, null,
    'web.outbound', 'ad-test:' || gen_random_uuid()::text, at, properties);
  return 'stored';
exception when others then return sqlerrm;
end $$;
create function pg_temp.must_store(result text, label text) returns void language plpgsql as $$
begin if result <> 'stored' then raise exception 'EXPECTED_STORED %: %', label, result; end if; end $$;
create function pg_temp.must_refuse(result text, label text) returns void language plpgsql as $$
begin if result = 'stored' then raise exception 'EXPECTED_REFUSAL %', label; end if; end $$;

do $$
declare
  admin_user uuid := '95700000-0000-4000-8000-000000000001';
  admin_allowlist uuid := '95700000-0000-4000-8000-000000000002';
  fresh uuid := '95700000-0000-4000-8000-0000000000ad';
  card text := '9dad1d26-e462-43e9-8b04-8905e91b3cdc';
  forged text := '95700000-0000-4000-8000-0000000000ff';
  link jsonb := '{"destinationHost":"newbrand.com","campaign":"home","placement":"content","linkKind":"external"}';
  ad jsonb;
  month date := date_trunc('month', statement_timestamp() at time zone 'Asia/Seoul')::date;
  row_count bigint;
  total record;
begin
  ad := jsonb_build_object('adId', fresh, 'advertiser', 'newbrand', 'adSlot', 'home_below_board');
  -- A banner no list knows is stored: both events, with and without the slot name; localvibe, the lost one, too.
  perform pg_temp.must_store(pg_temp.send('ad_impression', 'a', ad), 'new banner view');
  perform pg_temp.must_store(pg_temp.send('outbound_link_click', 'a', link || ad), 'new banner click');
  perform pg_temp.must_store(pg_temp.send('outbound_link_click', 'a', link || ad), 'repeat click');
  perform pg_temp.must_store(pg_temp.send('outbound_link_click', 'b', link || ad), 'click before one second of view');
  perform pg_temp.must_store(pg_temp.send('ad_impression', 'c', ad - 'adSlot'), 'view from an older web bundle');
  perform pg_temp.must_store(pg_temp.send('ad_impression', 'd', '{"adId":"4d095adc-f28d-48d7-96de-14482080363e","advertiser":"localvibe"}'), 'localvibe view');
  perform pg_temp.must_store(pg_temp.send('outbound_link_click', 'd', link || '{"adId":"4d095adc-f28d-48d7-96de-14482080363e","advertiser":"localvibe","adSlot":"home_below_board"}'), 'localvibe click');
  perform pg_temp.must_store(pg_temp.send('ad_impression', 'e', jsonb_build_object('adId', card, 'advertiser', 'kyaa', 'adSlot', 'past_events_partner')), 'fixed card view');
  perform pg_temp.must_store(pg_temp.send('ad_impression', 'f', jsonb_build_object('adId', forged, 'advertiser', 'someone')), 'forged id is stored');
  perform pg_temp.must_store(pg_temp.send('outbound_link_click', '8', link), 'ordinary link');
  -- One view per tab session and ad.
  perform pg_temp.must_refuse(pg_temp.send('ad_impression', 'a', ad), 'second view in the session');
  -- Shapes stay closed.
  perform pg_temp.must_refuse(pg_temp.send('ad_impression', '1', ad || '{"adId":"not-an-id"}'), 'bad id');
  perform pg_temp.must_refuse(pg_temp.send('ad_impression', '2', ad || '{"advertiser":"New Brand"}'), 'bad advertiser');
  perform pg_temp.must_refuse(pg_temp.send('ad_impression', '3', ad || '{"adSlot":"Home Slot"}'), 'bad slot');
  perform pg_temp.must_refuse(pg_temp.send('ad_impression', '4', ad - 'advertiser'), 'view without advertiser');
  perform pg_temp.must_refuse(pg_temp.send('ad_impression', '5', ad || '{"destinationHost":"newbrand.com"}'), 'view with extra key');
  perform pg_temp.must_refuse(pg_temp.send('outbound_link_click', '6', link || '{"adSlot":"home_mid"}'), 'slot without ad');
  perform pg_temp.must_refuse(pg_temp.send('outbound_link_click', '7', link || ad || '{"userId":"x"}'), 'click with extra key');

  insert into public.app_users(id,privy_user_id,verified_email) values(admin_user,'did:test:ad-report','ad-report@example.invalid');
  insert into public.admin_allowlist(id,normalized_verified_email,status)
    values(admin_allowlist,'ad-report@example.invalid','active');
  insert into public.home_banners(id,kind,placement,category,publication_status,sort_order)
    values(fresh,'announcement','home_below_board','ad','draft',9001);
  insert into public.home_banner_localizations(banner_id,locale,title,description,cta_label,href,alt)
    values(fresh,'ko','새 광고','','보기','https://newbrand.com/','새 광고'),(fresh,'en','New ad','','See','https://newbrand.com/','New ad');

  create temporary table report on commit drop as
    select * from public.read_admin_ad_report(admin_user, admin_allowlist, month);
  select * into strict total from report r where r.ad_id = fresh and r.day is null;
  -- sessions: a (view + 2 clicks), b (click only), c (view only)
  if (total.advertiser, total.title, total.exposed_sessions, total.clicks, total.clicked_sessions, total.exposed_clicked_sessions)
     is distinct from ('newbrand', '새 광고', 2::bigint, 3::bigint, 2::bigint, 1::bigint) then
    raise exception 'REPORT_TOTAL_WRONG %', total;
  end if;
  select count(*) into row_count from report r where r.ad_id = fresh and r.day = (statement_timestamp() at time zone 'Asia/Seoul')::date
    and r.exposed_sessions = 2 and r.clicks = 3 and r.clicked_sessions = 2;
  if row_count <> 1 then raise exception 'REPORT_DAY_WRONG'; end if;
  if not exists (select 1 from report r where r.ad_id = card::uuid and r.day is null and r.exposed_sessions = 1 and r.advertiser = 'kyaa') then
    raise exception 'REPORT_FIXED_CARD_MISSING'; end if;
  if exists (select 1 from report r where r.ad_id = forged::uuid) then raise exception 'REPORT_SHOWS_FORGED_ID'; end if;

  begin
    perform * from public.read_admin_ad_report(admin_user, gen_random_uuid(), month);
    raise exception 'REPORT_ALLOWED_STRANGER';
  exception when others then
    if sqlerrm = 'REPORT_ALLOWED_STRANGER' then raise; end if;
  end;
  if pg_catalog.has_function_privilege('authenticated', 'public.read_admin_ad_report(uuid,uuid,date)', 'execute')
     or pg_catalog.has_function_privilege('anon', 'public.read_admin_ad_report(uuid,uuid,date)', 'execute') then
    raise exception 'REPORT_PRIVILEGE_OPEN'; end if;
  raise notice 'AD_MEASUREMENT_ALL_SLOTS PASS';
end $$;
rollback;
