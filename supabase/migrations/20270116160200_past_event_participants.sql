-- 지난 이벤트 카드의 참여 수. 행사별로 실제 기록의 회원 수만 세어 합계만 돌려준다(회원 식별자 없음).
-- 뱅크시는 LIVE 캠페인과, 같은 경품 3종을 건 회차를 함께 센다. 시험·체험 회차는 뺀다.
create function public.read_public_past_event_stats() returns jsonb
language sql stable security definer set search_path='' as $$
 with banksy as (
  select c.id from public.live_benefit_campaigns c
  where c.status='published' and c.cancelled_at is null and c.entry_closes_at<=now()
   and not exists(select 1 from public.past_draw_test_rounds t where t.campaign_id=c.id)
   and (
    exists(select 1 from public.live_events l where l.id=c.live_event_id and l.slug='elina-banksy-instagram-20260918')
    or exists(select 1 from public.live_benefit_campaign_items i where i.campaign_id=c.id and i.benefit_id in (
     '81fc87bf-5264-43dd-ba08-95cf2ffc949b','a2cd7407-282f-42a9-b562-aee70a271de4','fff318a6-24c7-4012-8290-3494a55e287c'))
   )
 )
 select jsonb_build_object(
  'banksyCampaignIds',(select coalesce(jsonb_agg(id order by id),'[]'::jsonb) from banksy),
  'counts',jsonb_build_object(
   'elinaBanksy',(select count(distinct e.app_user_id) from public.benefit_ticket_entries e where e.campaign_id in (select id from banksy)),
   'runmusic',(select count(*) from (
     select app_user_id from public.runmusic_registrations
     union select app_user_id from public.runmusic_missions) r),
   'waveFanpage',(select count(*) from public.kyaa_wave_participants where event_key='kyaa-wave-2026'),
   'xOpen',(select count(*) from public.fan_reactions r join public.celebrities c on c.id=r.celebrity_id
     where c.slug='x-opening-1116'),
   -- 팬페이지 좋아요 이벤트: 페이지별 시작일부터 11/23 끝까지, 여러 페이지를 눌러도 한 사람으로 센다.
   'fanpageLikes',(select count(distinct r.app_user_id) from public.fan_reactions r join public.celebrities c on c.id=r.celebrity_id
     join (values ('elina','2026-11-17T00:00:00+09:00'::timestamptz),('changha','2026-11-18T00:00:00+09:00'),
       ('yuna','2026-11-19T00:00:00+09:00')) w(slug,starts_at) on w.slug=c.slug
     where r.completed_at>=w.starts_at and r.completed_at<'2026-11-24T00:00:00+09:00')
  )
 )
$$;
revoke all on function public.read_public_past_event_stats() from public,anon,authenticated;
grant execute on function public.read_public_past_event_stats() to service_role;

-- 소유자가 슈퍼유저·BYPASSRLS가 아니면(dev byus_admin) FORCE row security 표마다 그 역할 전용 읽기 정책이 있어야 0행이 아니다.
do $access$
declare r record; t text; gaps text[] := '{}';
begin
  select o.oid, o.rolname, o.rolsuper, o.rolbypassrls into r from pg_proc f join pg_roles o on o.oid = f.proowner
    where f.oid = 'public.read_public_past_event_stats()'::regprocedure;
  if r.rolsuper then return; end if;
  foreach t in array array['live_benefit_campaigns','live_benefit_campaign_items','live_events','benefit_ticket_entries',
      'past_draw_test_rounds','runmusic_registrations','runmusic_missions','kyaa_wave_participants','fan_reactions','celebrities'] loop
    begin execute format('grant select on table public.%I to %I', t, r.rolname); exception when insufficient_privilege then null; end;
    if not r.rolbypassrls and exists (select 1 from pg_class c where c.oid = ('public.' || t)::regclass and c.relrowsecurity and (c.relforcerowsecurity or c.relowner <> r.oid))
       and not exists (select 1 from pg_policy p where p.polrelid = ('public.' || t)::regclass and r.oid = any(p.polroles) and p.polpermissive and p.polcmd in ('*','r')) then
      begin
        execute format('create policy %I on public.%I for select to %I using (true)', 'past_event_owner_' || r.rolname, t, r.rolname);
      exception when insufficient_privilege then null; end;
    end if;
    if not r.rolbypassrls and exists (select 1 from pg_class c where c.oid = ('public.' || t)::regclass and c.relrowsecurity and (c.relforcerowsecurity or c.relowner <> r.oid))
       and not exists (select 1 from pg_policy p where p.polrelid = ('public.' || t)::regclass and r.oid = any(p.polroles) and p.polpermissive and p.polcmd in ('*','r')) then
      gaps := gaps || format('%s has no select policy on %s', r.rolname, t);
    end if;
    if not has_table_privilege(r.oid, ('public.' || t)::regclass, 'select') then
      gaps := gaps || format('%s lacks select on %s', r.rolname, t);
    end if;
  end loop;
  if cardinality(gaps) > 0 then raise exception 'PAST_EVENT_STATS_OWNER_GAP: %', array_to_string(gaps, '; '); end if;
end $access$;

notify pgrst, 'reload schema';
