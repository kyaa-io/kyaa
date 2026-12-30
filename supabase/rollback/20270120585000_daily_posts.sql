-- Rollback of 20270120585000_daily_posts.sql
begin;
drop function if exists public.list_daily_posts(uuid, text, timestamptz, uuid, integer, public.content_locale, text);
-- 'daily' goes back out of the reserved list (re-add the 20261220020000 array, after the web rollback).
alter table public.celebrities drop constraint celebrities_slug_not_reserved;
alter table public.celebrities add constraint celebrities_slug_not_reserved check (slug <> all (array[
  'account-deletion','admin','api','auth','benefits','bias','c','celebrities','community','connect','creator','credits','events','fandom','fans','gallery','go','groups','guide',
  'instagram-link-preview','live','login','my','notices','notifications','o','onboarding','open-app','operator','pages','passports',
  'privacy','rankings','runmusic-notice','s','settings','stamps','support','t','terms','videos','fonts','images','share','_next','.well-known'
]::text[]));
notify pgrst, 'reload schema';
commit;
