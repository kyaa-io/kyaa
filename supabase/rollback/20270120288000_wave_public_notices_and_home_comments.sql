-- Rollback of 20270120288000_wave_public_notices_and_home_comments.sql: the check-in guard of fan_web_content_target covers every Wave resource again.
create or replace function public.fan_web_content_target_before_proof(p_app_user_id uuid,p_target_type text,p_target_id uuid,p_locale public.content_locale default 'ko'::public.content_locale)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if public.is_kyaa_wave_resource(p_target_type,p_target_id::text) and not public.kyaa_wave_checked_in(p_app_user_id) then return null; end if;
 if p_target_type='fan_clip' and exists(select 1 from public.fan_clips c join public.celebrities creator on creator.id=c.celebrity_id where c.id=p_target_id and creator.slug='kyaa-wave-fanpage' and not public.kyaa_wave_checked_in(c.app_user_id)) then return null; end if;
 return public.fan_web_content_target_before_wave_media(p_app_user_id,p_target_type,p_target_id,p_locale);
end $$;
drop function public.kyaa_wave_public_read(text,uuid);
