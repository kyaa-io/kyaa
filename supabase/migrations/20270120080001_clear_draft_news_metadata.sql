begin;
create function public.clear_draft_news_metadata() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.news_creator_id := null;
  new.source_title := null;
  new.source_name := null;
  new.source_url := null;
  return new;
end $$;
create trigger clear_draft_news_metadata before update of category on public.home_notices
for each row when (old.category = 'news' and new.category <> 'news')
execute function public.clear_draft_news_metadata();
commit;
