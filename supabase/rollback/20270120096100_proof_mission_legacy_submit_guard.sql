-- Rollback of 20270120096100_proof_mission_legacy_submit_guard.sql: the certification list links every mission to the old submit screen
-- again, and that screen can store a proof mission's row without a proof_type (approved with no points). No data is changed.
begin;
set local lock_timeout = '5s';
drop trigger if exists aa_proof_typeless_guard on public.certification_submissions;
drop function if exists public.certification_refuse_typeless_proof();
do $$
declare
  definition text;
  original constant text := $n$'/c/'||c.slug||'/certifications/'||m.id::text||'?locale='||p_locale::text$n$;
  patched constant text := $r$case when m.proof_type is not null and m.membership_platform is null then '/c/'||c.slug||'/proofs?type='||m.proof_type||'&mission='||m.id::text||coalesce('&platform='||m.proof_platform,'')||'&locale='||p_locale::text else '/c/'||c.slug||'/certifications/'||m.id::text||'?locale='||p_locale::text end$r$;
begin
  definition := pg_catalog.pg_get_functiondef('public.get_public_certifications_before_membership(text,public.content_locale)'::regprocedure);
  if position(patched in definition) > 0 then execute replace(definition, patched, original); end if;
end $$;
notify pgrst, 'reload schema';
commit;
