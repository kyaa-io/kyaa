-- The public outbound event stays anonymous. This private counterpart uses the UUID of outbound:<uuid>.
begin;
set local lock_timeout = '5s';

create table public.daily_buy_clicks (
  click_id uuid primary key,
  item_id uuid not null,
  notice_id uuid not null,
  celebrity_id uuid not null,
  brand text,
  app_user_id uuid references public.app_users(id) on delete set null,
  clicked_at timestamptz not null default statement_timestamp()
);
create index daily_buy_clicks_time on public.daily_buy_clicks(clicked_at, item_id);
alter table public.daily_buy_clicks enable row level security;
revoke all on public.daily_buy_clicks from public, anon, authenticated, service_role;

-- Use the existing ad_click budget in both directions. Keep item targets out of banner reports and badges.
create or replace function public.read_ad_click_rewards_today(p_actor uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with paid as (
    select l.action_key, l.target_key from public.dukjil_action_log l
    where l.app_user_id = p_actor and l.action_key in ('ad_click', 'ad_video') and l.points > 0
      and l.kst_date = public.dukjil_kst_date(public.dukjil_now()))
  select jsonb_build_object(
    'kstDate', public.dukjil_kst_date(public.dukjil_now()),
    'points', 5, 'dailyLimit', 10,
    'remaining', greatest(10 - (select count(*) from paid), 0),
    'claimed', coalesce((select jsonb_agg(substr(p.target_key, 8) order by p.target_key) from paid p where p.action_key = 'ad_click' and p.target_key like 'banner:%'), '[]'::jsonb))
$$;
create or replace view public.ad_reward_click_daily as
  select substr(l.target_key, 8)::uuid as banner_id, l.kst_date, count(*) as reward_clicks,
    count(distinct l.app_user_id) as rewarded_members, sum(l.points) as points
  from public.dukjil_action_log l
  where l.action_key = 'ad_click' and l.points > 0 and l.target_key like 'banner:%'
  group by 1, 2;

create function public.read_daily_buy_rewards_today(p_actor uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.read_ad_click_rewards_today(p_actor) || jsonb_build_object('claimed',
    coalesce(jsonb_agg(substr(target_key, 6) order by target_key), '[]'::jsonb))
  from public.dukjil_action_log
  where app_user_id = p_actor and action_key = 'ad_click' and target_key like 'item:%'
    and points > 0 and kst_date = public.dukjil_kst_date(public.dukjil_now())
$$;

create function public.record_daily_buy_click(p_actor uuid, p_item uuid, p_click uuid, p_locale public.content_locale, p_enabled boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamptz := public.dukjil_now();
  today date := public.dukjil_kst_date(v_now);
  v_key text := 'daily-buy:' || p_item::text || ':' || today::text;
  log_id uuid := extensions.gen_random_uuid();
  entry uuid;
  pol public.dukjil_policy_versions;
  prior public.dukjil_action_log;
  budget jsonb;
  amount integer;
  unpaid jsonb := jsonb_build_object('points',0,'capped',false,'reason',null,'replayed',false);
begin
  insert into public.daily_buy_clicks(click_id,item_id,notice_id,celebrity_id,brand,app_user_id)
    select p_click,i.id,n.id,c.id,i.brand,p_actor
    from public.notice_items i
    join public.celebrity_notices n on n.id = i.notice_id
    join public.celebrities c on c.id = n.celebrity_id
    where i.id = p_item and i.is_public and i.creator_confirmed_at is not null
      and i.category <> 'place' and i.link_url is not null
      and n.post_type = 'artist_post' and n.publication_status = 'published' and n.archived_at is null
      and c.status = 'published' and c.archived_at is null and public.creator_listed(c.id)
      and public.fan_web_content_target(p_actor,'notice',n.id,p_locale) is not null
    on conflict (click_id) do nothing;
  if not found or p_actor is null or p_enabled is not true then return unpaid; end if;
  -- A wallet failure must not discard the click or leave a partial credit.
  begin
    if not public.dukjil_b3_payable(p_actor) then return unpaid || '{"reason":"ACCOUNT_INACTIVE"}'::jsonb; end if;

    perform public.group_wallet_lock(p_actor);
    select * into prior from public.dukjil_action_log
      where app_user_id = p_actor and action_key = 'ad_click' and source_key = v_key;
    if found then return unpaid || jsonb_build_object('points',prior.points,'replayed',true); end if;
    pol := public.dukjil_active_policy(v_now);
    if pol.version is null then return unpaid || '{"reason":"POLICY_INACTIVE"}'::jsonb; end if;
    budget := public.read_ad_click_rewards_today(p_actor);
    if (budget->>'remaining')::integer <= 0 then return unpaid || '{"reason":"POINT_CAP","capped":true}'::jsonb; end if;
    amount := (budget->>'points')::integer;
    entry := public.group_wallet_post(p_actor,'fan_point',amount::bigint,'dukjil_action',log_id);
    insert into public.dukjil_action_log(id,app_user_id,action_key,source_key,request_key,points,ledger_id,capped,policy_version,kst_date,target_key)
      values(log_id,p_actor,'ad_click',v_key,log_id,amount,entry,false,pol.version,today,'item:' || p_item::text);
    return unpaid || jsonb_build_object('points',amount);
  exception when others then
    raise warning 'daily buy reward failed: %', sqlstate;
    return unpaid || '{"reason":"REWARD_UNAVAILABLE"}'::jsonb;
  end;
end $$;

create function public.read_admin_outbound_with_items(p_actor_app_user_id uuid,p_actor_admin_allowlist_id uuid,p_days integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  report jsonb;
begin
  -- Runs assert_active_admin and validates the requested time range.
  report := public.read_admin_outbound_analytics(p_actor_app_user_id,p_actor_admin_allowlist_id,p_days);
  return report || jsonb_build_object('dailyItems', coalesce((
    select jsonb_agg(jsonb_build_object('itemId',item_id,'clicks',clicks) order by clicks desc,item_id)
    from (select item_id,count(*) clicks from public.daily_buy_clicks
      where clicked_at between (report->>'from')::timestamptz and (report->>'to')::timestamptz
      group by item_id) grouped
  ),'[]'::jsonb));
end $$;

revoke all on function public.read_daily_buy_rewards_today(uuid), public.record_daily_buy_click(uuid,uuid,uuid,public.content_locale,boolean),
  public.read_admin_outbound_with_items(uuid,uuid,integer) from public, anon, authenticated;
grant execute on function public.read_daily_buy_rewards_today(uuid), public.record_daily_buy_click(uuid,uuid,uuid,public.content_locale,boolean),
  public.read_admin_outbound_with_items(uuid,uuid,integer) to service_role;
do $$ begin
  perform public.b3_owner_access('public.record_daily_buy_click(uuid,uuid,uuid,public.content_locale,boolean)', array[
    'notice_items:select','celebrity_notices:select','celebrities:select','dukjil_action_log:select,insert','daily_buy_clicks:insert,select']);
  perform public.b3_owner_execute('public.record_daily_buy_click(uuid,uuid,uuid,public.content_locale,boolean)', array[
    'public.creator_listed(uuid)','public.fan_web_content_target(uuid,text,uuid,public.content_locale)',
    'public.dukjil_now()','public.dukjil_kst_date(timestamptz)','public.dukjil_b3_payable(uuid)','public.group_wallet_lock(uuid,boolean)',
    'public.dukjil_active_policy(timestamptz)','public.group_wallet_post(uuid,text,bigint,text,uuid)','public.read_ad_click_rewards_today(uuid)']);
  perform public.b3_owner_access('public.read_daily_buy_rewards_today(uuid)', array['dukjil_action_log:select']);
  perform public.b3_owner_execute('public.read_daily_buy_rewards_today(uuid)', array[
    'public.dukjil_now()','public.dukjil_kst_date(timestamptz)','public.read_ad_click_rewards_today(uuid)']);
  perform public.b3_owner_execute('public.read_admin_outbound_with_items(uuid,uuid,integer)', array['public.read_admin_outbound_analytics(uuid,uuid,integer)']);
end $$;
notify pgrst, 'reload schema';
commit;
