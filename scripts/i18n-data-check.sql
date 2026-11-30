-- 번역 빠진 공개 콘텐츠 세기(FB-1129-I18N-LEAK-LINT). 읽기 전용: 아무것도 바꾸지 않는다.
--   psql -X -v ON_ERROR_STOP=1 -P footer=off -f scripts/i18n-data-check.sql
-- 콘텐츠 언어(content_locale)는 ko·en 두 칸이다. 화면 13개 언어 중 나머지 11개(ja·zh-Hans·zh-Hant·es·id·vi·th·pt·fr·ru·mn)는
-- 저장 칸이 없어 모든 행이 '없음'이고, 화면은 번역 서비스 결과나 영어·원문을 보인다. 그래서 아래 표는 고칠 수 있는 ko·en 칸을 센다.
--   missing_en     : 영어 행이 없다(영어 화면에서 한국어로 대신 보이거나 빠진다)
--   hangul_in_en   : 영어 행의 이름·제목에 한글이 있다(번역하지 않은 채 영어 칸에 넣음)
--   missing_ko     : 한국어 행이 없다
--   no_column_rows : 11개 언어 저장 칸이 없는 행 수(= 전체)
--   examples       : 고칠 대상 앞 10개(공개 주소 이름)
-- 두 번째 표 creator_display_names: 공개 크리에이터의 11개 언어 이름 칸(celebrities.display_names, 20270117300100) 중 빈 언어가 있는 수. 빈 언어는 영어 이름으로 보인다.
--   published · without_any(칸이 전부 빔) · missing_some(일부 언어 빔) · examples(앞 10개)
begin transaction read only;

with source(area, key, locale, text) as (
  select 'creator', c.slug, l.locale::text, l.name from public.celebrities c
    left join public.celebrity_localizations l on l.celebrity_id = c.id
    where c.status = 'published' and c.archived_at is null
  union all
  select 'home_notice', n.slug, l.locale::text, l.title from public.home_notices n
    left join public.home_notice_localizations l on l.notice_id = n.id
    where n.publication_status = 'published' and n.archived_at is null
  union all
  select 'fanpage_notice', n.slug, l.locale::text, l.title from public.celebrity_notices n
    left join public.celebrity_notice_localizations l on l.notice_id = n.id
    where n.publication_status = 'published' and n.archived_at is null
  union all
  -- 그림에 글이 들어간 배너는 title 이 비어 있을 수 있어 alt 를 이어 본다.
  select 'home_banner', b.id::text, l.locale::text, concat_ws(' ', l.title, l.description, l.cta_label, l.alt) from public.home_banners b
    left join public.home_banner_localizations l on l.banner_id = b.id
    where b.publication_status = 'published'
  union all
  select 'live_event', e.slug, l.locale::text, l.title from public.live_events e
    left join public.live_event_localizations l on l.live_event_id = e.id
    where e.publication_status = 'published' and e.archived_at is null
  union all
  select 'benefit', b.slug, l.locale::text, l.title from public.benefits b
    left join public.benefit_localizations l on l.benefit_id = b.id
    where b.publication_status = 'published' and b.archived_at is null
), item as (
  select area, key,
    bool_or(locale = 'ko') is true as has_ko,
    bool_or(locale = 'en') is true as has_en,
    bool_or(locale = 'en' and text ~ '[가-힣ㄱ-ㅎㅏ-ㅣ]') is true as en_hangul
  from source group by area, key
)
select area,
  count(*) as published,
  count(*) filter (where not has_en) as missing_en,
  count(*) filter (where en_hangul) as hangul_in_en,
  count(*) filter (where not has_ko) as missing_ko,
  count(*) as no_column_rows,
  coalesce(array_to_string((array_agg(key order by key) filter (where not has_en or en_hangul))[1:10], ' '), '') as examples
from item group by area order by area;

select 'creator_display_names' as area,
  count(*) as published,
  count(*) filter (where display_names = '{}'::jsonb) as without_any,
  count(*) filter (where display_names <> '{}'::jsonb and not display_names ?& array['ja','zh-Hans','zh-Hant','es','id','vi','th','pt','fr','ru','mn']) as missing_some,
  coalesce(array_to_string((array_agg(slug order by slug) filter (where not display_names ?& array['ja','zh-Hans','zh-Hant','es','id','vi','th','pt','fr','ru','mn']))[1:10], ' '), '') as examples
from public.celebrities where status = 'published' and archived_at is null;

rollback;
