-- Post detail: the next newer and the next older post of the same fan board, in the board's latest order (created_at, id).
-- Read only. Every row is judged by fan_web_content_visible, the same choke point as read_fan_posts, so a members-only,
-- hidden, deleted, blocked or proof post is skipped for a viewer who cannot read it, and its title never leaves the database.
begin;
set local lock_timeout='5s';
create function public.read_fan_post_neighbors(p_app_user_id uuid,p_post_id uuid,p_locale public.content_locale default 'ko')
returns jsonb language sql stable security definer set search_path='' as $$
 with here as (
  select p.id,p.celebrity_id,p.created_at from public.fan_posts p
   join public.celebrities c on c.id=p.celebrity_id and c.status='published' and c.archived_at is null
  where p.id=p_post_id and public.fan_web_content_visible(p_app_user_id,'fan_post',p.id))
 -- offset 0 keeps the ordered walk below the permission check, so it stops at the first readable post.
 select jsonb_build_object(
  'newer',(select public.fan_web_post_json(p_app_user_id,n.id,p_locale) from (
     select p.id from public.fan_posts p
     where p.celebrity_id=here.celebrity_id and p.deleted_at is null and p.hidden_at is null
       and (p.created_at,p.id)>(here.created_at,here.id)
     order by p.created_at,p.id offset 0) n
   where public.fan_web_content_visible(p_app_user_id,'fan_post',n.id) limit 1),
  'older',(select public.fan_web_post_json(p_app_user_id,o.id,p_locale) from (
     select p.id from public.fan_posts p
     where p.celebrity_id=here.celebrity_id and p.deleted_at is null and p.hidden_at is null
       and (p.created_at,p.id)<(here.created_at,here.id)
     order by p.created_at desc,p.id desc offset 0) o
   where public.fan_web_content_visible(p_app_user_id,'fan_post',o.id) limit 1))
 from here
$$;
revoke all on function public.read_fan_post_neighbors(uuid,uuid,public.content_locale) from public,anon,authenticated;
grant execute on function public.read_fan_post_neighbors(uuid,uuid,public.content_locale) to service_role;
commit;
