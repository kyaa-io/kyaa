begin;
drop trigger clear_draft_news_metadata on public.home_notices;
drop function public.clear_draft_news_metadata();
commit;
