-- Offline pop-up stamp tours: one tour, a booth per brand with a 4-letter attendance code,
-- prizes, and an automatic lucky-draw entry once every booth is stamped.
-- The next pop-up only needs new rows here (tour, booths, prizes); the page and admin read them.
-- Codes are created when this migration runs, so they never appear in the repository.
begin;

create table public.popup_stamp_tours (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 60),
  title text not null check (length(btrim(title)) between 1 and 120),
  venue_ko text not null check (length(btrim(venue_ko)) between 1 and 200),
  venue_en text not null check (length(btrim(venue_en)) between 1 and 200),
  daily_hours text not null check (length(btrim(daily_hours)) between 1 and 40),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  announce_on date not null,
  notice_slug text references public.home_notices(slug) on delete set null,
  poster_url text check (poster_url is null or poster_url ~ '^/[a-z0-9/_.-]+$'),
  host_page_slug text check (host_page_slug is null or host_page_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  created_at timestamptz not null default clock_timestamp(),
  check (starts_at < ends_at)
);

create function public.popup_stamp_new_code()
returns text language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea := extensions.gen_random_bytes(4);
  result text := '';
begin
  for i in 0..3 loop
    result := result || substr(alphabet, (get_byte(bytes, i) & 31) + 1, 1);
  end loop;
  return result;
end $$;

create table public.popup_stamp_booths (
  tour_slug text not null references public.popup_stamp_tours(slug) on delete cascade,
  position smallint not null check (position between 1 and 20),
  brand_key text not null check (brand_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(brand_key) <= 40),
  brand_name text not null check (length(btrim(brand_name)) between 1 and 60),
  brand_url text check (brand_url is null or (brand_url ~ '^https://[^[:space:]]+$' and length(brand_url) <= 500)),
  logo_url text check (logo_url is null or logo_url ~ '^/[a-z0-9/_.-]+$'),
  page_slug text check (page_slug is null or page_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  code text not null default public.popup_stamp_new_code() check (code ~ '^[A-HJ-NP-Z2-9]{4}$'),
  primary key (tour_slug, position),
  unique (tour_slug, brand_key),
  unique (tour_slug, code)
);

create table public.popup_stamp_prizes (
  tour_slug text not null references public.popup_stamp_tours(slug) on delete cascade,
  position smallint not null check (position between 1 and 40),
  brand_key text not null,
  item_name text not null check (length(btrim(item_name)) between 1 and 80),
  quantity smallint not null check (quantity between 1 and 1000),
  image_url text check (image_url is null or image_url ~ '^/[a-z0-9/_.-]+$'),
  product_url text check (product_url is null or (product_url ~ '^https://[^[:space:]]+$' and length(product_url) <= 500)),
  primary key (tour_slug, position),
  foreign key (tour_slug, brand_key) references public.popup_stamp_booths(tour_slug, brand_key)
);

create table public.popup_stamp_checkins (
  tour_slug text not null,
  position smallint not null,
  app_user_id uuid not null references public.app_users(id),
  method text not null check (method in ('code', 'qr')),
  created_at timestamptz not null default clock_timestamp(),
  primary key (tour_slug, app_user_id, position),
  foreign key (tour_slug, position) references public.popup_stamp_booths(tour_slug, position)
);
create index popup_stamp_checkins_booth on public.popup_stamp_checkins(tour_slug, position);

create table public.popup_stamp_wrong_codes (
  id bigint generated always as identity primary key,
  tour_slug text not null references public.popup_stamp_tours(slug),
  app_user_id uuid not null references public.app_users(id),
  created_at timestamptz not null default clock_timestamp()
);
create index popup_stamp_wrong_codes_recent on public.popup_stamp_wrong_codes(app_user_id, tour_slug, created_at);

create table public.popup_stamp_entries (
  tour_slug text not null references public.popup_stamp_tours(slug),
  app_user_id uuid not null references public.app_users(id),
  entered_at timestamptz not null default clock_timestamp(),
  primary key (tour_slug, app_user_id)
);

create table public.popup_stamp_winners (
  tour_slug text not null,
  prize_position smallint not null,
  app_user_id uuid not null,
  drawn_at timestamptz not null default clock_timestamp(),
  primary key (tour_slug, app_user_id),
  foreign key (tour_slug, prize_position) references public.popup_stamp_prizes(tour_slug, position),
  foreign key (tour_slug, app_user_id) references public.popup_stamp_entries(tour_slug, app_user_id)
);

alter table public.popup_stamp_tours enable row level security;
alter table public.popup_stamp_booths enable row level security;
alter table public.popup_stamp_prizes enable row level security;
alter table public.popup_stamp_checkins enable row level security;
alter table public.popup_stamp_wrong_codes enable row level security;
alter table public.popup_stamp_entries enable row level security;
alter table public.popup_stamp_winners enable row level security;

-- Public page state. Codes never leave the database here; p_user adds the visitor's own stamps.
create function public.popup_stamp_state(p_user uuid, p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'slug', t.slug, 'title', t.title, 'venue', jsonb_build_object('ko', t.venue_ko, 'en', t.venue_en),
    'hours', t.daily_hours, 'startsAt', t.starts_at, 'endsAt', t.ends_at, 'announceOn', t.announce_on,
    'noticeSlug', t.notice_slug, 'posterUrl', t.poster_url, 'hostPageSlug', t.host_page_slug,
    'booths', (select coalesce(jsonb_agg(jsonb_build_object(
        'position', b.position, 'brandKey', b.brand_key, 'brandName', b.brand_name,
        'brandUrl', b.brand_url, 'logoUrl', b.logo_url, 'pageSlug', b.page_slug,
        'checkedAt', (select c.created_at from public.popup_stamp_checkins c
                       where c.tour_slug = b.tour_slug and c.position = b.position and c.app_user_id = p_user))
        order by b.position), '[]'::jsonb)
      from public.popup_stamp_booths b where b.tour_slug = t.slug),
    'prizes', (select coalesce(jsonb_agg(jsonb_build_object(
        'position', z.position, 'brandKey', z.brand_key, 'itemName', z.item_name, 'quantity', z.quantity,
        'imageUrl', z.image_url, 'productUrl', z.product_url) order by z.position), '[]'::jsonb)
      from public.popup_stamp_prizes z where z.tour_slug = t.slug),
    'entered', case when p_user is null then null
      else exists (select 1 from public.popup_stamp_entries e where e.tour_slug = t.slug and e.app_user_id = p_user) end)
  from public.popup_stamp_tours t where t.slug = p_slug
$$;

-- One stamp per booth per member. Wrong codes are counted (8 within 10 minutes pauses input);
-- they return a status instead of raising so the count is kept.
create function public.popup_stamp_check_in(p_user uuid, p_slug text, p_code text, p_method text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  tour public.popup_stamp_tours;
  booth public.popup_stamp_booths;
  normalized text := upper(btrim(coalesce(p_code, '')));
  wrong integer;
  inserted integer;
  stamped integer;
  total integer;
  newly_entered boolean := false;
begin
  if p_user is null or p_method not in ('code', 'qr') then raise exception 'POPUP_STAMP_INVALID_REQUEST'; end if;
  select * into tour from public.popup_stamp_tours where slug = p_slug;
  if not found then raise exception 'POPUP_STAMP_NOT_FOUND'; end if;
  if clock_timestamp() < tour.starts_at or clock_timestamp() >= tour.ends_at then
    return jsonb_build_object('status', 'closed');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('popup_stamp:' || p_slug || ':' || p_user::text, 0));
  select count(*) into wrong from public.popup_stamp_wrong_codes
    where app_user_id = p_user and tour_slug = p_slug and created_at > clock_timestamp() - interval '10 minutes';
  if wrong >= 8 then return jsonb_build_object('status', 'rate_limited'); end if;
  select * into booth from public.popup_stamp_booths where tour_slug = p_slug and code = normalized;
  if not found then
    insert into public.popup_stamp_wrong_codes(tour_slug, app_user_id) values (p_slug, p_user);
    return jsonb_build_object('status', 'wrong_code', 'attemptsLeft', greatest(0, 7 - wrong));
  end if;
  insert into public.popup_stamp_checkins(tour_slug, position, app_user_id, method)
    values (p_slug, booth.position, p_user, p_method) on conflict do nothing;
  get diagnostics inserted = row_count;
  select count(*) into stamped from public.popup_stamp_checkins where tour_slug = p_slug and app_user_id = p_user;
  select count(*) into total from public.popup_stamp_booths where tour_slug = p_slug;
  if stamped = total then
    insert into public.popup_stamp_entries(tour_slug, app_user_id) values (p_slug, p_user) on conflict do nothing;
    get diagnostics newly_entered = row_count;
  end if;
  return jsonb_build_object('status', case when inserted = 1 then 'checked_in' else 'already' end,
    'position', booth.position, 'brandName', booth.brand_name, 'stamped', stamped, 'total', total,
    'entered', stamped = total, 'newlyEntered', newly_entered);
end $$;

create function public.popup_stamp_admin_read(p_admin uuid, p_allowlist uuid, p_slug text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  begin perform public.assert_active_admin(p_admin, p_allowlist, false);
  exception when others then raise exception 'POPUP_STAMP_FORBIDDEN'; end;
  select jsonb_build_object(
    'slug', t.slug, 'title', t.title, 'startsAt', t.starts_at, 'endsAt', t.ends_at, 'announceOn', t.announce_on,
    'booths', (select coalesce(jsonb_agg(jsonb_build_object('position', b.position, 'brandName', b.brand_name, 'code', b.code,
        'checkins', (select count(*) from public.popup_stamp_checkins c where c.tour_slug = b.tour_slug and c.position = b.position))
        order by b.position), '[]'::jsonb) from public.popup_stamp_booths b where b.tour_slug = t.slug),
    'participants', (select count(distinct c.app_user_id) from public.popup_stamp_checkins c where c.tour_slug = t.slug),
    'entries', (select count(*) from public.popup_stamp_entries e where e.tour_slug = t.slug),
    'prizes', (select coalesce(jsonb_agg(jsonb_build_object('position', z.position, 'brandKey', z.brand_key,
        'itemName', z.item_name, 'quantity', z.quantity) order by z.position), '[]'::jsonb)
      from public.popup_stamp_prizes z where z.tour_slug = t.slug),
    'winners', (select coalesce(jsonb_agg(jsonb_build_object('prizePosition', w.prize_position, 'appUserId', w.app_user_id,
        'email', u.verified_email, 'drawnAt', w.drawn_at) order by w.prize_position, w.app_user_id), '[]'::jsonb)
      from public.popup_stamp_winners w join public.app_users u on u.id = w.app_user_id where w.tour_slug = t.slug))
  into result from public.popup_stamp_tours t where t.slug = p_slug;
  if result is null then raise exception 'POPUP_STAMP_NOT_FOUND'; end if;
  if jsonb_array_length(result->'winners') > 0 then
    insert into public.audit_logs(actor_app_user_id, actor_admin_allowlist_id, action, entity_type, entity_id, correlation_id, before_after_summary)
      values (p_admin, p_allowlist, 'popup_stamp.winners_read', 'popup_stamp_tour', p_slug, extensions.gen_random_uuid(), '{}'::jsonb);
  end if;
  return result;
end $$;

-- Draws once after the tour ends: each prize unit goes to a different entrant, prizes in order.
create function public.popup_stamp_admin_draw(p_admin uuid, p_allowlist uuid, p_correlation uuid, p_slug text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  tour public.popup_stamp_tours;
  prize public.popup_stamp_prizes;
  drawn integer;
begin
  begin perform public.assert_active_admin(p_admin, p_allowlist, true);
  exception when others then raise exception 'POPUP_STAMP_FORBIDDEN'; end;
  if p_correlation is null then raise exception 'POPUP_STAMP_INVALID_REQUEST'; end if;
  select * into tour from public.popup_stamp_tours where slug = p_slug for update;
  if not found then raise exception 'POPUP_STAMP_NOT_FOUND'; end if;
  if clock_timestamp() < tour.ends_at then raise exception 'POPUP_STAMP_NOT_ENDED'; end if;
  if exists (select 1 from public.popup_stamp_winners where tour_slug = p_slug) then
    return public.popup_stamp_admin_read(p_admin, p_allowlist, p_slug);
  end if;
  for prize in select * from public.popup_stamp_prizes where tour_slug = p_slug order by position loop
    insert into public.popup_stamp_winners(tour_slug, prize_position, app_user_id)
      select p_slug, prize.position, e.app_user_id from public.popup_stamp_entries e
      where e.tour_slug = p_slug
        and not exists (select 1 from public.popup_stamp_winners w where w.tour_slug = p_slug and w.app_user_id = e.app_user_id)
      order by extensions.gen_random_bytes(16) limit prize.quantity;
  end loop;
  select count(*) into drawn from public.popup_stamp_winners where tour_slug = p_slug;
  insert into public.audit_logs(actor_app_user_id, actor_admin_allowlist_id, action, entity_type, entity_id, correlation_id, before_after_summary)
    values (p_admin, p_allowlist, 'popup_stamp.drawn', 'popup_stamp_tour', p_slug, p_correlation,
      jsonb_build_object('winners', drawn, 'entries', (select count(*) from public.popup_stamp_entries where tour_slug = p_slug)));
  return public.popup_stamp_admin_read(p_admin, p_allowlist, p_slug);
end $$;

-- FLENO holiday pop-up, 2026-12-24 to 12-27, 11:00-19:00 KST. Winners are announced on 12-29.
insert into public.home_notices(slug, category, publication_status, published_at, ever_published_at)
values ('fleno-holiday-popup-2026', 'event', 'published', '2026-12-24 00:00+09', '2026-12-24 00:00+09')
on conflict (slug) do nothing;
insert into public.home_notice_localizations(notice_id, locale, title, body_json)
select n.id, v.locale::public.content_locale, v.title, v.body::jsonb
from public.home_notices n, (values
  ('ko', 'HOLIDAY POP-UP with 데패뉴 스탬프 투어',
   '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"12월 24일부터 27일까지 한남동 팝업의 5개 브랜드에서 출석 도장을 모두 모으면 럭키드로우에 자동으로 응모됩니다. 당첨자는 12월 29일 이 공지와 이메일로 알려 드립니다."}]},{"type":"paragraph","content":[{"type":"text","text":"스탬프 투어 페이지","marks":[{"type":"link","attrs":{"href":"/events/popup/fleno-holiday-2026"}}]}]}]}'),
  ('en', 'HOLIDAY POP-UP with DEPANEW stamp tour',
   '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"From December 24 to 27, collect the attendance stamp at all five brands of the Hannam pop-up to enter the lucky draw automatically. Winners will be announced on December 29 in this notice and by email."}]},{"type":"paragraph","content":[{"type":"text","text":"Stamp tour page","marks":[{"type":"link","attrs":{"href":"/events/popup/fleno-holiday-2026"}}]}]}]}')
) as v(locale, title, body)
where n.slug = 'fleno-holiday-popup-2026'
on conflict (notice_id, locale) do nothing;

insert into public.popup_stamp_tours(slug, title, venue_ko, venue_en, daily_hours, starts_at, ends_at, announce_on, notice_slug, poster_url, host_page_slug)
values ('fleno-holiday-2026', 'HOLIDAY POP-UP with 데패뉴',
  '서울 용산구 한남대로27가길 10', '10, Hannam-daero 27ga-gil, Yongsan-gu, Seoul', '11:00–19:00',
  '2026-12-24 11:00+09', '2026-12-27 19:00+09', '2026-12-29', 'fleno-holiday-popup-2026',
  '/images/events/fleno-holiday-2026/poster-v1.webp', 'fleno');

-- 코드는 인쇄 포스터와 같게 고정(사용자 12/23 '실제 코드도 우리가 정하고 인쇄부터'). 다음 투어는 기본값 popup_stamp_new_code() 사용.
insert into public.popup_stamp_booths(tour_slug, position, brand_key, brand_name, brand_url, logo_url, page_slug, code) values
  ('fleno-holiday-2026', 1, 'fleno', 'FLENO', 'https://www.fleno.co.kr/', '/images/events/fleno-holiday-2026/logo-fleno-v1.svg', 'fleno', 'KXKU'),
  ('fleno-holiday-2026', 2, 'lunecave', 'LUNECAVE', 'https://shopping.naver.com/window-products/designer/11962025083', '/images/events/fleno-holiday-2026/logo-lunecave-v1.png', null, 'RSCY'),
  ('fleno-holiday-2026', 3, 'le-yiel', 'Le yiel', 'https://m.leyiel.com/', '/images/events/fleno-holiday-2026/logo-le-yiel-v1.svg', null, 'M6C2'),
  ('fleno-holiday-2026', 4, 'f8ke-chemical-club', 'F8KE CHEMICAL CLUB', 'https://www.f8kechemicalclub.com/', '/images/events/fleno-holiday-2026/logo-f8ke-chemical-club-v1.svg', null, 'P3PT'),
  ('fleno-holiday-2026', 5, 'tose', 'TOSE', 'https://www.thetose.com/', '/images/events/fleno-holiday-2026/logo-tose-v1.svg', null, 'XD79');

insert into public.popup_stamp_prizes(tour_slug, position, brand_key, item_name, quantity, image_url, product_url) values
  ('fleno-holiday-2026', 1, 'fleno', 'Basic Logo T-shirt', 2, null,
   'https://www.fleno.co.kr/product/basic-logo-t-shirts-black/43/category/42/display/1/'),
  ('fleno-holiday-2026', 2, 'fleno', 'Wire Oversized Shirt', 1, '/images/events/fleno-holiday-2026/prize-fleno-shirt-v1.webp', 'https://www.fleno.co.kr/'),
  ('fleno-holiday-2026', 3, 'lunecave', 'T-shirt', 3, '/images/events/fleno-holiday-2026/prize-lunecave-v1.webp', 'https://shopping.naver.com/window-products/designer/11962025083'),
  ('fleno-holiday-2026', 4, 'le-yiel', 'Muffler', 3, '/images/events/fleno-holiday-2026/prize-le-yiel-v1.webp',
   'https://m.leyiel.com/product/detail.html?product_no=425&cate_no=93&display_group=1'),
  ('fleno-holiday-2026', 5, 'f8ke-chemical-club', 'Bandana', 3, '/images/events/fleno-holiday-2026/prize-f8ke-v1.webp', null),
  ('fleno-holiday-2026', 6, 'tose', 'T-shirt', 3, '/images/events/fleno-holiday-2026/prize-tose-v1.webp',
   'https://www.thetose.com/product/detail.html?product_no=113&cate_no=64&display_group=1');

-- DEV and clean installations can have different PostgREST roles.
do $$
declare
  role_name text;
  function_name text;
  tables text := 'public.popup_stamp_tours, public.popup_stamp_booths, public.popup_stamp_prizes, public.popup_stamp_checkins, public.popup_stamp_wrong_codes, public.popup_stamp_entries, public.popup_stamp_winners';
  functions text[] := array[
    'public.popup_stamp_new_code()',
    'public.popup_stamp_state(uuid,text)',
    'public.popup_stamp_check_in(uuid,text,text,text)',
    'public.popup_stamp_admin_read(uuid,uuid,text)',
    'public.popup_stamp_admin_draw(uuid,uuid,uuid,text)'
  ];
begin
  execute format('revoke all on %s from public', tables);
  foreach function_name in array functions loop
    execute format('revoke all on function %s from public', function_name);
  end loop;
  for role_name in select rolname from pg_catalog.pg_roles where rolname in ('anon', 'authenticated', 'service_role') loop
    execute format('revoke all on %s from %I', tables, role_name);
    foreach function_name in array functions loop
      execute format('revoke all on function %s from %I', function_name, role_name);
      if role_name = 'service_role' and function_name <> 'public.popup_stamp_new_code()' then
        execute format('grant execute on function %s to %I', function_name, role_name);
      end if;
    end loop;
  end loop;
end $$;
commit;
