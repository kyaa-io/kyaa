-- Post detail board list (FB-1130-POST-NEIGHBOR-THUMB-R2): under a post the page shows the same fan board it is on, opened at
-- the numbered page that holds this post. The board reads only hand out "the next page", so this read-only function answers how
-- many rows come before the post in that board: read_unified_creator_feed with p_source 'fans' (fan posts and cheers, newest
-- first by created_at, kind, id), judged by the same fan_web_content_target. Nothing but that count is returned.
-- null: this viewer cannot see the post on that board.
-- Order: database before or after the web. Without it the list opens at page 1. Rollback: drop the function.
begin;
set local lock_timeout = '5s';

create function public.read_post_board_position(p_app_user_id uuid, p_post_id uuid, p_locale public.content_locale default 'ko')
returns jsonb language sql stable security definer set search_path = '' as $$
  with here as (
    select p.id, p.created_at, p.celebrity_id
    from public.fan_posts p
    join public.celebrities c on c.id = p.celebrity_id and c.status = 'published' and c.archived_at is null
    join public.celebrity_localizations l on l.celebrity_id = c.id and l.locale = p_locale
    where p.id = p_post_id and public.fan_web_content_target(p_app_user_id, 'fan_post', p.id, p_locale) is not null
  )
  select jsonb_build_object('before',
    (select count(*) from public.fan_posts p
      where p.celebrity_id = here.celebrity_id and (p.created_at, p.id) > (here.created_at, here.id)
        and public.fan_web_content_target(p_app_user_id, 'fan_post', p.id, p_locale) is not null)
    -- At the same instant a fan post comes before a cheer, so only strictly newer cheers are in front.
    + (select count(*) from public.fan_lounge_messages m
      where m.celebrity_id = here.celebrity_id and m.reply_to_id is null and m.created_at > here.created_at
        and public.fan_web_content_target(p_app_user_id, 'cheer', m.id, p_locale) is not null)
  ) from here
$$;

revoke all on function public.read_post_board_position(uuid, uuid, public.content_locale) from public, anon, authenticated, service_role;
grant execute on function public.read_post_board_position(uuid, uuid, public.content_locale) to service_role;

notify pgrst, 'reload schema';
commit;
