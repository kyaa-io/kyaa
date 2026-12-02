-- FB-1202-ENDED-EVENT-BANNER: the "X 오픈 이벤트" home banner (follow -> repost -> like, /follow) is over, but production still
-- rotates it on the home page. Since 20270116040001 the home banners are rows of public.home_banners (no code list any
-- more), so the banner is taken down the way the admin screen does it: publication_status back to 'draft'.
-- DEV already has the row unpublished, so there this is a no-op. The row, its copy and its images stay and can be
-- published again from the banner manager. Rollback: supabase/rollback/20270119910000_unpublish_ended_x_open_event_banner.sql.
begin;
set local lock_timeout = '5s';

update public.home_banners
   set publication_status = 'draft', revision = revision + 1
 where id = 'fc1bd251-f675-4e69-82b0-26a8a73be41f'
   and publication_status = 'published';

commit;
