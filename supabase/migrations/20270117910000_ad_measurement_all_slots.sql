-- Every marked ad is measured. The database used to list the allowed banner ids; a banner the app measured but the
-- list lacked (localvibe, 2026-11-27) lost every view and every click. The ledger now checks the shape of the ad
-- fields, and the report decides which ids are real ads (admin banners and the fixed ad cards).
-- ORDER: apply before the web release (the new web sends adSlot). The old web keeps working with this applied.
-- record_product_event_v1 is patched on the definition current at apply time, so the earlier patches of the same
-- function stay (20270117300000 chemi_result_next, 20270117700000 channel "ai").
begin;
set local lock_timeout = '5s';

alter table public.fan_product_events
  drop constraint fan_ad_properties,
  add constraint fan_ad_properties check (
    (event_name <> 'ad_impression' and not (event_name = 'outbound_link_click' and properties ?| array['adId','advertiser','adSlot']))
    or coalesce(
      event_name in ('ad_impression', 'outbound_link_click')
      and source = 'web.outbound' and app_user_id is null and anonymous_session_hash is not null
      and celebrity_id is null and live_event_id is null and mission_id is null and benefit_id is null
      and (event_name <> 'ad_impression' or properties - array['adId','advertiser','adSlot'] = '{}'::jsonb)
      and jsonb_typeof(properties->'adId') = 'string'
      and properties->>'adId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      and jsonb_typeof(properties->'advertiser') = 'string'
      and char_length(properties->>'advertiser') <= 40 and properties->>'advertiser' ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
      and (not properties ? 'adSlot' or (jsonb_typeof(properties->'adSlot') = 'string'
        and char_length(properties->>'adSlot') <= 40 and properties->>'adSlot' ~ '^[a-z0-9]+(_[a-z0-9]+)*$'))
    , false)
  ) not valid;

alter table public.fan_product_events
  drop constraint fan_product_events_outbound_link_contract,
  add constraint fan_product_events_outbound_link_contract check (
    event_name <> 'outbound_link_click' or (
      app_user_id is null
      and anonymous_session_hash is not null
      and celebrity_id is null
      and live_event_id is null
      and mission_id is null
      and benefit_id is null
      and source in ('web.outbound','mobile.outbound')
      and jsonb_typeof(properties) = 'object'
      and properties ?& array['destinationHost','campaign','placement','linkKind']
      and (properties - array['adId','advertiser','adSlot','destinationHost','campaign','placement','linkKind']::text[]) = '{}'::jsonb
      and jsonb_typeof(properties->'destinationHost') = 'string'
      and char_length(properties->>'destinationHost') between 1 and 253
      and properties->>'destinationHost' ~ '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z0-9]([a-z0-9-]*[a-z0-9])?$'
      and jsonb_typeof(properties->'campaign') = 'string'
      and char_length(properties->>'campaign') between 1 and 80
      and properties->>'campaign' ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'
      and jsonb_typeof(properties->'placement') = 'string'
      and properties->>'placement' in ('fanpage_hero','header','footer','content')
      and jsonb_typeof(properties->'linkKind') = 'string'
      and properties->>'linkKind' in ('ticket','website','social','external')
    )
  ) not valid;

do $patch$
declare
  signature regprocedure := 'public.record_product_event_v1(smallint,text,uuid,text,uuid,uuid,uuid,uuid,text,text,timestamptz,jsonb)'::regprocedure;
  definition text := pg_catalog.pg_get_functiondef(signature);
  anchor text := $a$p_properties - array['adId','advertiser','destinationHost','campaign','placement','linkKind']$a$;
begin
  if position(anchor in definition) = 0 then raise exception 'AD_MEASUREMENT_RPC_SHAPE_CHANGED'; end if;
  execute replace(definition, anchor, $a$p_properties - array['adId','advertiser','adSlot','destinationHost','campaign','placement','linkKind']$a$);
end
$patch$;

-- Per ad and Korea-time day, plus one month row per ad (day null). Sessions are anonymous tab sessions, not people.
-- A published ad banner with nothing recorded keeps a zero row, so a slot that stops recording is visible.
create function public.read_admin_ad_report(p_actor uuid, p_allowlist uuid, p_month date)
returns table(day date, ad_id uuid, advertiser text, title text,
  exposed_sessions bigint, clicks bigint, clicked_sessions bigint, exposed_clicked_sessions bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_active_admin(p_actor, p_allowlist, false);
  return query
  with fixed(id, name) as (values
    -- The profile video notice card (kyaa's own ad) and the ad cards written in the code (PAST_EVENT_AD_IDS).
    ('a14add42-75f4-4483-a0d0-1fd24a87ee71'::uuid, '나영석 PD 영상 공지'),
    ('14a6d5cb-5faf-4a02-818e-15fe760497cf'::uuid, '창하 런뮤직 광고 영상'),
    ('9dad1d26-e462-43e9-8b04-8905e91b3cdc'::uuid, '광고·협업 문의 띠')),
  ads as (
    select b.id, coalesce(f.name, nullif(btrim(l.title), '')) as name,
      b.category = 'ad' and b.publication_status = 'published' as listed
    from public.home_banners b
    left join public.home_banner_localizations l on l.banner_id = b.id and l.locale = 'ko'
    left join fixed f on f.id = b.id
    union all
    select f.id, f.name, false from fixed f where not exists (select 1 from public.home_banners b where b.id = f.id)
  ),
  events as (
    select (e.occurred_at at time zone 'Asia/Seoul')::date as day, a.id, e.anonymous_session_hash as session,
      e.event_name, e.properties->>'advertiser' as advertiser, e.occurred_at
    from public.fan_product_events e join ads a on a.id::text = e.properties->>'adId'
    where e.event_name in ('ad_impression', 'outbound_link_click')
      and e.occurred_at >= (p_month::timestamp at time zone 'Asia/Seoul')
      and e.occurred_at < ((p_month + interval '1 month') at time zone 'Asia/Seoul')
  ),
  per_session as (
    select ev.day, ev.id, ev.session,
      bool_or(ev.event_name = 'ad_impression') as exposed,
      count(*) filter (where ev.event_name = 'outbound_link_click') as clicks,
      (array_agg(ev.advertiser order by ev.occurred_at desc))[1] as advertiser,
      grouping(ev.day) as whole_month
    from events ev
    group by grouping sets ((ev.day, ev.id, ev.session), (ev.id, ev.session))
  ),
  totals as (
    select s.day, s.id,
      max(s.advertiser) as advertiser,
      count(*) filter (where s.exposed) as exposed_sessions,
      coalesce(sum(s.clicks), 0)::bigint as clicks,
      count(*) filter (where s.clicks > 0) as clicked_sessions,
      count(*) filter (where s.exposed and s.clicks > 0) as exposed_clicked_sessions
    from per_session s group by s.whole_month, s.day, s.id
  )
  select t.day, a.id, t.advertiser, a.name,
    coalesce(t.exposed_sessions, 0)::bigint, coalesce(t.clicks, 0)::bigint,
    coalesce(t.clicked_sessions, 0)::bigint, coalesce(t.exposed_clicked_sessions, 0)::bigint
  from ads a left join totals t on t.id = a.id
  where a.listed or t.id is not null
  order by t.day desc nulls first, t.advertiser nulls last, a.id;
end $$;
revoke all on function public.read_admin_ad_report(uuid, uuid, date) from public, anon, authenticated;
grant execute on function public.read_admin_ad_report(uuid, uuid, date) to service_role;

notify pgrst, 'reload schema';
commit;

-- Validate outside the transaction above, so the ledger is not locked against new events while old rows are checked.
begin;
set local lock_timeout = '5s';
alter table public.fan_product_events validate constraint fan_ad_properties;
alter table public.fan_product_events validate constraint fan_product_events_outbound_link_contract;
commit;
