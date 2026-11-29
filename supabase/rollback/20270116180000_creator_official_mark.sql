-- Rollback of 20270116180000_creator_official_mark.sql. Roll the web back first (it reads list_creators_without_official_mark).
-- Pages that had the mark switched off show it again when the column goes.
begin;
set local lock_timeout = '5s';
drop function if exists public.list_creators_without_official_mark();
alter table public.celebrities drop column if exists official_mark;
commit;
