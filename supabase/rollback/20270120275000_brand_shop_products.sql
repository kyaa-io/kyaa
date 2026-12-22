-- Rollback of 20270120275000_brand_shop_products.sql (web first: the fan page '상품' tab and /api/internal/brand-shop call these).
-- Mirrored products are copies of the stores' public lists; they are dropped with their tables and come back on the next read.
begin;
drop function public.ingest_brand_shop(uuid, boolean, text, jsonb);
drop function public.read_brand_shop(text);
drop function public.read_brand_shop_sources();
drop table public.brand_shop_products;
drop table public.brand_shop_sources;
notify pgrst, 'reload schema';
commit;
