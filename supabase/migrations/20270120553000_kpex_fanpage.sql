-- KPEX-FANPAGE-IMPL-1228: the KPEX fan page (/kpex), prepared and NOT public.
-- KPEX is one creator row (slug 'kpex') on the existing fan page frame. Every public surface (the page, its notices, directory, search,
-- sitemap, the ticket-alert form) reads published creators only, so a 'draft' row is invisible and its address answers 404.
-- A published notice needs a published creator (assert_notice_publishable), so the creator and its three notices are switched together
-- by one function. Making the page public:   select public.set_kpex_fanpage_public(true);
-- Hiding it again:                           select public.set_kpex_fanpage_public(false);
-- (The group page row is created by the existing publish trigger. The founders notice is the page's 'welcome' notice, so the publish
-- trigger does not add a generic welcome notice to the board.)
-- Ticket alerts: email only, no account. Public submit through the app server only (service_role). A row is kept once per address.
-- Rollback: supabase/rollback/20270120553000_kpex_fanpage.sql.
begin;
set local lock_timeout = '5s';

create table public.kpex_ticket_alerts (
  email_normalized text primary key check(char_length(email_normalized)<=254 and email_normalized=lower(email_normalized) and email_normalized ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' and email_normalized !~ '[[:cntrl:]]'),
  locale text not null check(locale in ('ko','en')),
  consent_text_version text not null check(consent_text_version ~ '^[a-z0-9-]{1,40}$'),
  consented_at timestamptz not null default clock_timestamp(),
  created_at timestamptz not null default clock_timestamp()
);

create table public.kpex_ticket_alert_rate_limits (
  ip_hash text primary key check(ip_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  submission_count integer not null check(submission_count>0)
);

alter table public.kpex_ticket_alerts enable row level security;
alter table public.kpex_ticket_alerts force row level security;
alter table public.kpex_ticket_alert_rate_limits enable row level security;
alter table public.kpex_ticket_alert_rate_limits force row level security;
revoke all on public.kpex_ticket_alerts,public.kpex_ticket_alert_rate_limits from public,anon,authenticated,service_role;

-- Same address twice answers true without a second row (the page then shows "Subscribed" and cannot be used to ask which addresses are on the list).
-- A hidden page takes no sign-ups: KPEX_NOT_OPEN.
create function public.submit_kpex_ticket_alert(p_locale text,p_email text,p_consent boolean,p_consent_version text,p_ip_hash text)
returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare total integer; now_at timestamptz:=clock_timestamp();
begin
  if p_locale is null or p_locale not in ('ko','en') or p_consent is distinct from true
    or p_consent_version is null or p_consent_version !~ '^[a-z0-9-]{1,40}$'
    or p_email is null or p_email<>lower(p_email) or char_length(p_email)>254 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or p_email ~ '[[:cntrl:]]'
    or p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$'
  then raise exception 'KPEX_ALERT_INVALID'; end if;
  if not exists(select 1 from public.celebrities where slug='kpex' and status='published' and archived_at is null) then raise exception 'KPEX_NOT_OPEN'; end if;

  insert into public.kpex_ticket_alert_rate_limits(ip_hash,window_started_at,submission_count) values(p_ip_hash,now_at,1)
  on conflict(ip_hash) do update set
    window_started_at=case when public.kpex_ticket_alert_rate_limits.window_started_at<=now_at-interval '1 hour' then now_at else public.kpex_ticket_alert_rate_limits.window_started_at end,
    submission_count=case when public.kpex_ticket_alert_rate_limits.window_started_at<=now_at-interval '1 hour' then 1 else public.kpex_ticket_alert_rate_limits.submission_count+1 end;
  select submission_count into total from public.kpex_ticket_alert_rate_limits where ip_hash=p_ip_hash;
  if total>10 then raise exception 'KPEX_ALERT_RATE_LIMITED'; end if;

  insert into public.kpex_ticket_alerts(email_normalized,locale,consent_text_version) values(p_email,p_locale,p_consent_version) on conflict(email_normalized) do nothing;
  return true;
end $$;
revoke all on function public.submit_kpex_ticket_alert(text,text,boolean,text,text) from public,anon,authenticated,service_role;
grant execute on function public.submit_kpex_ticket_alert(text,text,boolean,text,text) to service_role;

do $seed$
declare v_creator uuid := '4b0a6f0e-3a25-4d4e-9f07-6d1f3f6c1a28'; n_founders uuid := '0f6a2f6e-7a3c-4f19-8d3a-5b2f9c1d7e01'; n_sponsors uuid := '0f6a2f6e-7a3c-4f19-8d3a-5b2f9c1d7e02'; n_tickets uuid := '0f6a2f6e-7a3c-4f19-8d3a-5b2f9c1d7e03';
begin
  if exists(select 1 from public.celebrities where slug = 'kpex') then
    raise notice 'kpex already exists; seed skipped';
    return;
  end if;

  -- status stays 'draft': hidden everywhere until the one-line update above.
  -- fan_count 0: the published_celebrities view only shows rows with a fan count.
  insert into public.celebrities(id,slug,image_url,image_position,roles,primary_role,status,display_order,fan_count)
    values (v_creator,'kpex','/images/celebrities/kpex/profile.webp','center',array['creator']::public.celebrity_role[],'creator','draft',(select coalesce(max(display_order),0)+1 from public.celebrities),0);
  insert into public.celebrity_localizations(celebrity_id,locale,name,summary,image_alt) values
    (v_creator,'ko','KPEX 2027','한류 세대를 위한 뉴욕 코믹콘','KPEX 로고'),
    (v_creator,'en','KPEX 2027','Comic con for the Hallyu Generation','KPEX logo');

  insert into public.celebrity_schedules(celebrity_id,kind,title_ko,title_en,description_ko,description_en,starts_at,ends_at,time_zone,location,official_source_url,status,idempotency_key,request_hash)
    values (v_creator,'event','KPEX 2027','KPEX 2027','','', '2027-05-29 10:00:00-04','2027-05-31 16:00:00-04','America/New_York','Javits Center, New York','https://kpexevents.com/','published','0f6a2f6e-7a3c-4f19-8d3a-5b2f9c1d7e10',repeat('0',64));

  -- Drafts: set_kpex_fanpage_public(true) publishes them (with the creator), dated by source_published_at.
  insert into public.celebrity_notices(id,celebrity_id,slug,pinned,post_type,visibility,publication_status,notice_kind,source_published_at) values
    (n_founders,v_creator,'from-the-founders',false,'notice','public','draft','welcome','2026-12-24 12:00:00+09'),
    (n_sponsors,v_creator,'brand-booths-and-broadcast-sponsors',false,'notice','public','draft','standard','2026-12-24 11:00:00+09'),
    (n_tickets,v_creator,'ticket-on-sale-date',false,'notice','public','draft','standard','2026-12-24 10:00:00+09');

  insert into public.celebrity_notice_localizations(notice_id,locale,title,body_json) values
    (n_founders,'ko','KPEX, 뉴욕 코믹콘·PAX·Anime NYC를 만든 사람들의 새 행사',
      $j${"type":"doc","content":[
        {"type":"image","attrs":{"src":"/images/notices/kpex-founders.webp","alt":"KPEX 창립자"}},
        {"type":"paragraph","content":[{"type":"text","text":"KPEX는 뉴욕 코믹콘, PAX, Anime NYC를 함께 만든 사람들이 여는 한국 대중문화 박람회입니다."}]},
        {"type":"paragraph","content":[{"type":"text","text":"2027년 5월 29일부터 31일까지 뉴욕 Javits Center에서 열립니다."}]}]}$j$::jsonb),
    (n_founders,'en','KPEX, from the founders of New York Comic Con, PAX and Anime NYC',
      $j${"type":"doc","content":[
        {"type":"image","attrs":{"src":"/images/notices/kpex-founders.webp","alt":"KPEX founders"}},
        {"type":"paragraph","content":[{"type":"text","text":"KPEX is the Korean Pop Culture Expo, from the people who built New York Comic Con, PAX and Anime NYC."}]},
        {"type":"paragraph","content":[{"type":"text","text":"It runs May 29–31, 2027 at the Javits Center in New York."}]}]}$j$::jsonb),
    (n_sponsors,'ko','KPEX 2027 브랜드 부스·방송 스폰서 모집',
      $j${"type":"doc","content":[
        {"type":"paragraph","content":[{"type":"text","text":"KPEX 2027이 브랜드 부스와 방송 스폰서를 모집합니다."}]},
        {"type":"bulletList","content":[
          {"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"방송 스폰서십: MADE IN KOREA(가제), KPEX 현장 촬영"}]}]},
          {"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"브랜드 부스: K 카테고리 8개 홀"}]}]}]},
        {"type":"paragraph","content":[{"type":"text","text":"규격·가격과 조건은 문의해 주세요. 이 페이지의 '참가 문의하기'로 보내시면 됩니다."}]}]}$j$::jsonb),
    (n_sponsors,'en','KPEX 2027: brand booths and broadcast sponsors wanted',
      $j${"type":"doc","content":[
        {"type":"paragraph","content":[{"type":"text","text":"KPEX 2027 is looking for brand booths and broadcast sponsors."}]},
        {"type":"bulletList","content":[
          {"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Broadcast sponsorship: MADE IN KOREA (working title), filmed at KPEX"}]}]},
          {"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Brand booths: 8 K-category halls"}]}]}]},
        {"type":"paragraph","content":[{"type":"text","text":"Booth sizes, pricing and terms are on request. Use Contact us on this page."}]}]}$j$::jsonb),
    (n_tickets,'ko','티켓 오픈일은 이 게시판에 먼저 올려요',
      $j${"type":"doc","content":[
        {"type":"paragraph","content":[{"type":"text","text":"티켓 오픈일은 이 게시판에 가장 먼저 올립니다."}]},
        {"type":"paragraph","content":[{"type":"text","text":"티켓 오픈 알림에 이메일을 남기면 소식 메일로도 받아볼 수 있어요."}]}]}$j$::jsonb),
    (n_tickets,'en','Ticket on-sale date will be posted here first',
      $j${"type":"doc","content":[
        {"type":"paragraph","content":[{"type":"text","text":"The ticket on-sale date will be posted on this board first."}]},
        {"type":"paragraph","content":[{"type":"text","text":"Leave your email under Ticket alerts to get it by email as well."}]}]}$j$::jsonb);
end
$seed$;

create function public.set_kpex_fanpage_public(p_public boolean) returns void
language plpgsql security definer set search_path='' as $$
declare v_creator uuid;
begin
  if p_public is null then raise exception 'KPEX_PUBLIC_FLAG_REQUIRED'; end if;
  select id into v_creator from public.celebrities where slug='kpex' for update;
  if v_creator is null then raise exception 'KPEX_NOT_FOUND'; end if;
  if p_public then
    update public.celebrities set status='published',published_at=now() where id=v_creator and status<>'published';
    update public.celebrity_notices set publication_status='published',published_at=coalesce(published_at,now()),ever_published_at=coalesce(ever_published_at,now())
      where celebrity_id=v_creator and publication_status<>'published' and archived_at is null;
  else
    update public.celebrity_notices set publication_status='draft',published_at=null where celebrity_id=v_creator and publication_status='published' and archived_at is null;
    update public.celebrities set status='draft',published_at=null where id=v_creator and status<>'draft';
  end if;
end $$;
revoke all on function public.set_kpex_fanpage_public(boolean) from public,anon,authenticated,service_role;

commit;
