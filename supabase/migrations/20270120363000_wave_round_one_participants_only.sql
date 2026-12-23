-- kyaa wave round 1 (12/23 decision: the 2026-10-22 event was private, so its page is for its checked-in participants only). Undoes the public read that
-- 20270120288000 added: the check-in guard of fan_web_content_target covers every Wave resource again, the published Wave notices and the 'wave-home-cheer'
-- thread included. The app server (server/wave/access.ts) no longer lets those reads through without check-in either. Round 2 lives on a home notice and is not
-- a Wave resource, so it stays public.
-- Rollback: supabase/rollback/20270120363000_wave_round_one_participants_only.sql.
create or replace function public.fan_web_content_target_before_proof(p_app_user_id uuid,p_target_type text,p_target_id uuid,p_locale public.content_locale default 'ko'::public.content_locale)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if public.is_kyaa_wave_resource(p_target_type,p_target_id::text) and not public.kyaa_wave_checked_in(p_app_user_id) then return null; end if;
 if p_target_type='fan_clip' and exists(select 1 from public.fan_clips c join public.celebrities creator on creator.id=c.celebrity_id where c.id=p_target_id and creator.slug='kyaa-wave-fanpage' and not public.kyaa_wave_checked_in(c.app_user_id)) then return null; end if;
 return public.fan_web_content_target_before_wave_media(p_app_user_id,p_target_type,p_target_id,p_locale);
end $$;
drop function public.kyaa_wave_public_read(text,uuid);
