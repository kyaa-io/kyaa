-- Rollback of 20270119910000: publish the X 오픈 이벤트 home banner again (only if it exists and is a draft).
begin;
set local lock_timeout = '5s';

update public.home_banners
   set publication_status = 'published', revision = revision + 1
 where id = 'fc1bd251-f675-4e69-82b0-26a8a73be41f'
   and publication_status = 'draft';

commit;
