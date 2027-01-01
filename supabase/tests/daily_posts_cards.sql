-- Local fixture only; everything is rolled back. Which 일상 posts are cards is decided by `daily_post_picture` alone, and the answer printed
-- at the end is apps/web/server/__fixtures__/daily-rows.json, which the web test turns into the same number of cards.
\set ON_ERROR_STOP on
do $$ begin if inet_server_addr() is not null and not inet_server_addr() << '127.0.0.0/8'::inet then
  raise exception 'Local database required'; end if; end $$;
begin;
create temporary table daily_case(n int primary key, slug text, visibility text, item text, content jsonb, cover_of text, card boolean) on commit drop;
insert into daily_case values
  (1,'photo','public','dress','[{"type":"image","attrs":{"alt":"photo","src":"/images/notices/fan-record.webp","width":720,"height":1280}},{"type":"paragraph","content":[{"type":"text","text":"wear this dress?"}]}]',null,true),
  (2,'cover','public','hat','[{"type":"paragraph","content":[{"type":"text","text":"new hat"}]},{"type":"paragraph","content":[{"type":"text","text":"https://www.instagram.com/p/DailyCover/","marks":[{"type":"link","attrs":{"href":"https://www.instagram.com/p/DailyCover/"}}]}]}]','https://www.instagram.com/p/DailyCover/',true),
  -- The line shows an address that has a cover, but its link opens another one.
  (3,'other-link','public','belt','[{"type":"paragraph","content":[{"type":"text","text":"https://www.instagram.com/p/DailyOther/","marks":[{"type":"link","attrs":{"href":"https://example.com/shop"}}]}]}]','https://www.instagram.com/p/DailyOther/',false),
  (4,'no-cover','public','scarf','[{"type":"paragraph","content":[{"type":"text","text":"https://www.tiktok.com/@daily/video/123456789"}]}]',null,false),
  (5,'text','public','ring','[{"type":"paragraph","content":[{"type":"text","text":"only words"}]}]',null,false),
  -- The same item again within 24 hours: the newer post is not a card, so the older one is shown.
  (6,'copy-without-picture','public','coat','[{"type":"paragraph","content":[{"type":"text","text":"coat"}]}]',null,false),
  (7,'copy-with-picture','public','coat','[{"type":"image","attrs":{"alt":"photo","src":"/images/notices/fan-record.webp"}}]',null,true),
  (8,'copy-older','public','coat','[{"type":"image","attrs":{"alt":"photo","src":"/images/notices/fan-record.webp"}}]',null,false),
  (9,'members','members','bag','[{"type":"image","attrs":{"alt":"photo","src":"/images/notices/fan-record.webp"}}]',null,false),
  -- Two lines with a cover: the first one is the picture. A cover line inside other text is not one.
  (10,'two-covers','public','boots','[{"type":"paragraph","content":[{"type":"text","text":"see https://www.instagram.com/p/DailyOther/"}]},{"type":"paragraph","content":[{"type":"text","text":" https://www.tiktok.com/@daily/video/987654321 "}]},{"type":"paragraph","content":[{"type":"text","text":"https://www.instagram.com/p/DailyCover/"}]}]','https://www.tiktok.com/@daily/video/987654321',true),
  -- One address without a cover on 100 lines, then another with one: the limit of 100 counts addresses, not lines.
  (11,'repeated-address','public','gloves',(select jsonb_agg('{"type":"paragraph","content":[{"type":"text","text":"https://www.instagram.com/p/DailyNone/"}]}'::jsonb) from generate_series(1,100))
    || '[{"type":"paragraph","content":[{"type":"text","text":"https://www.instagram.com/p/DailyLast/"}]}]','https://www.instagram.com/p/DailyLast/',true),
  -- Written from `www.`: the web reads it as the https address, and so does `source_address_line` (supabase/tests/source_address_line.sql).
  (12,'www-address','public','socks','[{"type":"paragraph","content":[{"type":"text","text":"www.instagram.com/p/DailyWww/"}]}]','https://www.instagram.com/p/DailyWww/',true);
create function pg_temp.case_id(n int) returns uuid language sql as $$ select ('0d0d0d0d-0101-4000-8000-0000000007'||lpad(n::text,2,'0'))::uuid $$;

insert into public.celebrities(id,slug,status,image_url,roles,primary_role,published_at) select pg_temp.case_id(99),'daily-cards-test','published','/favicon.ico',roles,primary_role,published_at from public.celebrities where slug='yuna';
insert into public.celebrity_localizations(celebrity_id,locale,name,summary,image_alt) select pg_temp.case_id(99), l::public.content_locale, 'daily cards test', 'test', 'test' from unnest(array['ko','en']) l;
insert into public.celebrity_notices(id,celebrity_id,slug,publication_status,pinned,published_at,ever_published_at,revision,notice_kind,post_type,visibility,source_published_at)
  select pg_temp.case_id(n), pg_temp.case_id(99), 'daily-case-'||slug, 'published', false, t.at, t.at, 1, 'standard', 'artist_post', visibility, t.at
  from daily_case cross join lateral (select timestamptz '2026-12-30 12:00+09' - make_interval(hours => n) as at) t;
insert into public.celebrity_notice_localizations(notice_id,locale,title,body_json)
  select pg_temp.case_id(n), l::public.content_locale, 'case '||slug, jsonb_build_object('type','doc','content',content) from daily_case cross join unnest(array['ko','en']) l;
insert into public.notice_items(id,notice_id,category,name,is_public,creator_confirmed_at) select pg_temp.case_id(50+n), pg_temp.case_id(n), 'fashion', item, true, now() from daily_case;
insert into public.video_thumbnails(id,notice_id,storage_path,thumbnail_path,width,height,byte_size,sha256,source_host,source_url)
  select pg_temp.case_id(30+n), pg_temp.case_id(n), p.path||'.webp', p.path||'-thumbnail.webp', 720, 960, 100, repeat('a',64), split_part(split_part(cover_of,'/',3),'www.',2), cover_of
  from daily_case cross join lateral (select 'sns-ingest/'||pg_temp.case_id(n)||'/'||pg_temp.case_id(30+n) as path) p where cover_of is not null;
set local session_replication_role = replica;
insert into public.s3_storage_objects(bucket_id,name,metadata,state) select 'mobile-media', name, '{}', 'ready' from public.video_thumbnails t
  cross join lateral unnest(array[t.storage_path,t.thumbnail_path]) name where t.notice_id in (select pg_temp.case_id(n) from daily_case);
set local session_replication_role = origin;

do $$
declare page jsonb; cards int := 0; seen text[] := '{}'; expected text[]; before timestamptz; before_id uuid; body jsonb;
begin
  select array_agg('daily-case-'||slug order by n) into expected from daily_case where card;
  loop
    page := public.list_daily_posts(null,'fashion',before,before_id,2,'ko','daily-cards-test',true,before is null);
    -- The first page asks for the count; a page after it does not and gets no `total`.
    if before is null and (page->>'total')::int is distinct from cardinality(expected) then raise exception 'total %', page->>'total'; end if;
    if before is not null and page ? 'total' then raise exception 'total on a later page'; end if;
    if exists (select from jsonb_array_elements(page->'items') e where jsonb_typeof(e->'picture') <> 'object') then raise exception 'row without a picture'; end if;
    seen := seen || array(select e->>'slug' from jsonb_array_elements(page->'items') with ordinality x(e,o) order by o);
    exit when not (page->>'hasMore')::boolean;
    before := (page->'items'->-1->>'publishedAt')::timestamptz; before_id := (page->'items'->-1->>'id')::uuid;
  end loop;
  if seen <> expected then raise exception 'cards % expected %', seen, expected; end if;
  select body_json into body from public.celebrity_notice_localizations where notice_id=pg_temp.case_id(10) and locale='ko';
  if public.daily_post_picture(body) <> jsonb_build_object('kind','cover','src','/api/public/notice-media/'||pg_temp.case_id(40),'width',720,'height',960) then
    raise exception 'first cover %', public.daily_post_picture(body); end if;
  select body_json into body from public.celebrity_notice_localizations where notice_id=pg_temp.case_id(11) and locale='ko';
  if public.daily_post_picture(body)->>'src' is distinct from '/api/public/notice-media/'||pg_temp.case_id(41) then
    raise exception 'cover after a repeated address %', public.daily_post_picture(body); end if;
  -- An open tab from before the count: cards, and no `total` from the database either.
  page := public.list_daily_posts(null,'fashion',null,null,20,'ko','daily-cards-test',true);
  if page ? 'total' or jsonb_array_length(page->'items') <> cardinality(expected) then raise exception 'total without p_total'; end if;
  -- An app built before p_cards: every readable post, `coverSize`, and neither `picture` nor `total`.
  page := public.list_daily_posts(null,'fashion',null,null,20,'ko','daily-cards-test');
  if page ? 'total' or jsonb_array_length(page->'items') <> 9 or exists (select from jsonb_array_elements(page->'items') e where e ? 'picture' or not e ? 'coverSize') then
    raise exception 'old answer changed'; end if;
  if has_function_privilege('anon','public.daily_post_picture(jsonb)','execute') or has_function_privilege('authenticated','public.daily_post_picture(jsonb)','execute')
    or has_function_privilege('authenticated','public.list_daily_posts(uuid,text,timestamptz,uuid,integer,public.content_locale,text,boolean,boolean)','execute') then raise exception 'execute rights'; end if;
end $$;
\t on
\a
select public.list_daily_posts(null,'fashion',null,null,2,'ko','daily-cards-test',true,true);
rollback;
