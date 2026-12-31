begin;
set local lock_timeout = '5s';
create or replace view public.ad_reward_click_daily as
  select case when l.target_key like 'banner:%' then substr(l.target_key, 8)::uuid end as banner_id, l.kst_date, count(*) as reward_clicks,
    count(distinct l.app_user_id) as rewarded_members, sum(l.points) as points
  from public.dukjil_action_log l
  where l.action_key = 'ad_click' and l.points > 0 and l.target_key like 'banner:%'
  group by 1, 2;
commit;
