-- kyaa wave meeting home (12/18 decision: everything public except the participant space): readers who have not checked in may read the published notices of the
-- Wave page and the comments of its home thread ('wave-home-cheer'). Posts, albums, clips, LIVE, benefits and every other comment thread stay behind check-in,
-- and so does every write (the app server still requires check-in for them). Only the check-in guard of fan_web_content_target changes.
create function public.kyaa_wave_public_read(p_kind text,p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
  select case p_kind
    when 'notice' then exists(select 1 from public.celebrity_notices n where n.id=p_id and n.publication_status='published' and n.archived_at is null)
    when 'notice_comment' then exists(select 1 from public.celebrity_notice_comments x join public.celebrity_notices n on n.id=x.notice_id where x.id=p_id and n.slug='wave-home-cheer')
    else false end
$$;
revoke all on function public.kyaa_wave_public_read(text,uuid) from public,anon,authenticated,service_role;

create or replace function public.fan_web_content_target_before_proof(p_app_user_id uuid,p_target_type text,p_target_id uuid,p_locale public.content_locale default 'ko'::public.content_locale)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if public.is_kyaa_wave_resource(p_target_type,p_target_id::text) and not public.kyaa_wave_checked_in(p_app_user_id) and not public.kyaa_wave_public_read(p_target_type,p_target_id) then return null; end if;
 if p_target_type='fan_clip' and exists(select 1 from public.fan_clips c join public.celebrities creator on creator.id=c.celebrity_id where c.id=p_target_id and creator.slug='kyaa-wave-fanpage' and not public.kyaa_wave_checked_in(c.app_user_id)) then return null; end if;
 return public.fan_web_content_target_before_wave_media(p_app_user_id,p_target_type,p_target_id,p_locale);
end $$;
