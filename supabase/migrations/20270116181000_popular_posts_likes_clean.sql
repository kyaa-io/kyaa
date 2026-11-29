-- Hot board likes count real, other people only (FB-1130-SMALL-HIDE-R2 + HOT-POSTS-ALGO-BENCH-1130 plan A).
-- A like no longer counts when the liker is the post's author or when signup_raffle_referral_excluded(liker) is true
-- (admin allowlist, store testers, .test/.invalid/@privy.io accounts, restricted and inactive accounts). The sort is unchanged
-- (likes, comments, newest); the period windows are unchanged. The sorted list and the likeCount shown on each row use the same number.
-- The function keeps its signature, owner and grants, so this only swaps the two like counts inside its body.
-- Rollback: supabase/rollback/20270116181000_popular_posts_likes_clean.sql.
do $migration$
declare
  def text;
  old_fan text := '(select count(*) from public.fan_post_likes l where l.post_id=p.id) likes,';
  new_fan text := '(select count(*) from public.fan_post_likes l where l.post_id=p.id and l.app_user_id<>p.app_user_id and not public.signup_raffle_referral_excluded(l.app_user_id)) likes,';
  old_grp text := '(select count(*) from public.group_post_reactions r where r.post_id=p.id) likes,';
  new_grp text := '(select count(*) from public.group_post_reactions r where r.post_id=p.id and r.app_user_id<>p.author_id and not public.signup_raffle_referral_excluded(r.app_user_id)) likes,';
begin
  select pg_get_functiondef(p.oid) into strict def from pg_proc p
    where p.oid='public.read_public_popular_posts_period(uuid,public.content_locale,integer,boolean,text,text)'::regprocedure;
  if (length(def)-length(replace(def,old_fan,'')))/length(old_fan)<>1
    or (length(def)-length(replace(def,old_grp,'')))/length(old_grp)<>1 then
    raise exception 'POPULAR_POSTS_LIKES_CONTRACT_CHANGED';
  end if;
  execute replace(replace(def,old_fan,new_fan),old_grp,new_grp);
end $migration$;
notify pgrst,'reload schema';
