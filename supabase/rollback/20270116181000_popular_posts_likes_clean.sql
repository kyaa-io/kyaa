-- Rollback of 20270116181000_popular_posts_likes_clean.sql: the Hot board counts every like again.
do $rollback$
declare
  def text;
  old_fan text := '(select count(*) from public.fan_post_likes l where l.post_id=p.id) likes,';
  new_fan text := '(select count(*) from public.fan_post_likes l where l.post_id=p.id and l.app_user_id<>p.app_user_id and not public.signup_raffle_referral_excluded(l.app_user_id)) likes,';
  old_grp text := '(select count(*) from public.group_post_reactions r where r.post_id=p.id) likes,';
  new_grp text := '(select count(*) from public.group_post_reactions r where r.post_id=p.id and r.app_user_id<>p.author_id and not public.signup_raffle_referral_excluded(r.app_user_id)) likes,';
begin
  select pg_get_functiondef(p.oid) into strict def from pg_proc p
    where p.oid='public.read_public_popular_posts_period(uuid,public.content_locale,integer,boolean,text,text)'::regprocedure;
  if position(new_fan in def)=0 or position(new_grp in def)=0 then return; end if;
  execute replace(replace(def,new_fan,old_fan),new_grp,old_grp);
end $rollback$;
notify pgrst,'reload schema';
