-- FB-1210-FRIEND-ADD-POINT-R3: an SNS post proof approved without its 30 points.
--
-- The page's certification list (get_public_certifications) lists every certification mission and links each one to the old submit
-- screen (/c/<slug>/certifications/<id>). That screen calls submit_owned_certification_with_media, which stores the row without a
-- proof_type. For a proof mission that has no membership platform (sns_post, purchase, receipt, live_purchase, ...) such a row gets the
-- Telegram approval card, and its approval pays nothing: the old flow pays membership rows only, and review_certification_proof (the
-- only payer of sns_post and slot 09) reads rows with a proof_type only. Production: three sns_post rows came in this way (11/11, 11/23
-- x2), two were approved on 11/23 with no points, no stamp and no failure record.
--
-- 1. A row without a proof_type is refused for such a mission (CERTIFICATION_MISSION_UNAVAILABLE, the old flow's own code for a mission
--    that cannot be submitted). A before-insert trigger, so every old entry point (web, mobile media, live participation) is covered.
--    Membership missions keep the old flow (their rows are paid by it), and proof rows (submit_certification_proof) are untouched.
-- 2. The list links such a mission to the proof screen (/c/<slug>/proofs?type=<proof_type>&mission=<id>[&platform=<network>]), where the
--    submit records the type. The mission id travels with the link: a page can have several missions of one kind (an SNS post per
--    network), and the screen uploads to the one that was pressed.
--
-- Rows already stored are left as they are (no payout here).
-- Rollback: supabase/rollback/20270120096100_proof_mission_legacy_submit_guard.sql

begin;
set local lock_timeout = '5s';

create or replace function public.certification_refuse_typeless_proof() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.proof_type is null and exists (select 1 from public.certification_missions m
       where m.id = new.mission_id and m.proof_type is not null and m.membership_platform is null) then
    raise exception 'CERTIFICATION_MISSION_UNAVAILABLE' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.certification_refuse_typeless_proof() from public, anon, authenticated, service_role;
drop trigger if exists aa_proof_typeless_guard on public.certification_submissions;
create trigger aa_proof_typeless_guard before insert on public.certification_submissions
  for each row execute function public.certification_refuse_typeless_proof();

do $migration$
declare
  definition text;
  needle constant text := $n$'/c/'||c.slug||'/certifications/'||m.id::text||'?locale='||p_locale::text$n$;
  patched constant text := $r$case when m.proof_type is not null and m.membership_platform is null then '/c/'||c.slug||'/proofs?type='||m.proof_type||'&mission='||m.id::text||coalesce('&platform='||m.proof_platform,'')||'&locale='||p_locale::text else '/c/'||c.slug||'/certifications/'||m.id::text||'?locale='||p_locale::text end$r$;
begin
  definition := pg_catalog.pg_get_functiondef('public.get_public_certifications_before_membership(text,public.content_locale)'::regprocedure);
  if position(patched in definition) = 0 then
    if (length(definition) - length(replace(definition, needle, ''))) / length(needle) <> 1 then
      raise exception 'PROOF_MISSION_LIST_LINK_CONTRACT_CHANGED';
    end if;
    execute replace(definition, needle, patched);
  end if;
end $migration$;

notify pgrst, 'reload schema';
commit;
