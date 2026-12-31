-- Roll back the web first. Keep paid ledger entries and the banner-only filters:
-- removing the filters would misreport historical item clicks as banners.
begin;
drop function if exists public.read_admin_outbound_with_items(uuid,uuid,integer);
drop function if exists public.read_daily_buy_rewards_today(uuid);
drop function if exists public.record_daily_buy_click(uuid,uuid,uuid,public.content_locale,boolean);
-- Export private click history before removing the table if needed.
drop table if exists public.daily_buy_clicks;
notify pgrst, 'reload schema';
commit;
