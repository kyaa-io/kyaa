-- FB-1204-COMMENT-LIKE-MILEAGE (제보 197332): the +1 on a comment heart and on a reply button showed whatever the server would do,
-- so a heart the server refused (an earlier heart on that comment, today's 20, no passport for the page) still promised +1.
--
-- read_social_earn_comment_offers(actor, comment ids) answers, for the comments on one page of a post, which of them a heart and a
-- reply would still pay now, by the same checks record_social_earn (20270116040003/05) makes before paying:
--   both     active dukjil policy, payable account, someone else's live comment on a live post of a published creator whose
--            passport the actor holds.
--   like     not paid on this comment before (cancel and re-like replay the first row), fewer than 20 paid today.
--   reply    a top-level comment (only those have a reply button), no reply paid under it before, fewer than 10 paid today.
-- A reply the comment mission pays instead is decided when it is written; this read does not guess it. Read only: no row is written.
-- Rollback: supabase/rollback/20270119973100_social_earn_comment_offers.sql
begin;
set local lock_timeout = '5s';

create function public.read_social_earn_comment_offers(p_actor uuid, p_comment_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  today date := public.dukjil_kst_date(public.dukjil_now()); like_open boolean; reply_open boolean;
  none constant jsonb := jsonb_build_object('like', '[]'::jsonb, 'reply', '[]'::jsonb);
begin
  if p_actor is null or coalesce(cardinality(p_comment_ids), 0) = 0 then return none; end if;
  if cardinality(p_comment_ids) > 50 then raise exception 'GROUP_WALLET_INVALID' using errcode = 'P0001'; end if;
  if (public.dukjil_active_policy(public.dukjil_now())).version is null or not public.dukjil_b3_payable(p_actor) then return none; end if;
  like_open := (select count(*) from public.dukjil_action_log l
    where l.app_user_id = p_actor and l.action_key = 'comment_like' and l.kst_date = today and l.points > 0) < 20;
  reply_open := (select count(*) from public.dukjil_action_log l
    where l.app_user_id = p_actor and l.action_key = 'comment_reply' and l.kst_date = today and l.points > 0) < 10;
  return (
    with open_comments as (
      select c.id, c.parent_id from public.fan_post_comments c
        join public.fan_posts p on p.id = c.post_id
        join public.celebrities cel on cel.id = p.celebrity_id and cel.status = 'published' and cel.archived_at is null
        where c.id = any(p_comment_ids) and c.app_user_id <> p_actor
          and c.deleted_at is null and c.hidden_at is null and p.deleted_at is null and p.hidden_at is null
          and exists(select 1 from public.fan_passports fp where fp.app_user_id = p_actor and fp.celebrity_id = p.celebrity_id))
    select jsonb_build_object(
      'like', coalesce((select jsonb_agg(o.id order by o.id) from open_comments o where like_open
        and not exists(select 1 from public.dukjil_action_log l where l.app_user_id = p_actor and l.action_key = 'comment_like'
          and l.source_key = 'comment-like:' || o.id::text)), '[]'::jsonb),
      'reply', coalesce((select jsonb_agg(o.id order by o.id) from open_comments o where reply_open and o.parent_id is null
        and not exists(select 1 from public.dukjil_action_log l where l.app_user_id = p_actor and l.action_key = 'comment_reply'
          and l.target_key = 'comment:' || o.id::text)), '[]'::jsonb))
  );
end $$;

revoke all on function public.read_social_earn_comment_offers(uuid, uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.read_social_earn_comment_offers(uuid, uuid[]) to service_role;

do $$ begin
  perform public.b3_owner_execute('public.read_social_earn_comment_offers(uuid,uuid[])', array[
    'public.dukjil_now()', 'public.dukjil_kst_date(timestamptz)', 'public.dukjil_b3_payable(uuid)', 'public.dukjil_active_policy(timestamptz)']);
  perform public.b3_owner_access('public.read_social_earn_comment_offers(uuid,uuid[])', array[
    'fan_post_comments:select', 'fan_posts:select', 'celebrities:select', 'fan_passports:select', 'dukjil_action_log:select']);
end $$;

notify pgrst, 'reload schema';
commit;
