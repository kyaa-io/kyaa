-- Rollback of 20270119000000_creator_brands_commerce.sql (web first: the fan page and /api/internal/live-commerce call these).
-- Mileage already paid stays in dukjil_action_log and the wallet. Imported calendar entries stay as normal schedules.
-- Brand and click records are dropped with their tables.
begin;
drop function public.ingest_live_commerce(text, text, boolean, text, jsonb);
drop function public.record_brand_link_click(uuid, text, text, text);
drop function public.read_creator_commerce(text, public.content_locale, uuid);
drop function public.read_creator_commerce_settings(text);
drop table public.creator_commerce_runs;
drop table public.creator_commerce_broadcasts;
drop table public.creator_brand_click_daily;
drop table public.creator_brand_clicks;
drop table public.creator_brands;
drop table public.creator_commerce_settings;
drop function public.creator_brand_links_valid(jsonb);
notify pgrst, 'reload schema';
commit;
