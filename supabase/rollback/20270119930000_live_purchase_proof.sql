-- Rollback for 20270119930000_live_purchase_proof.sql. Roll the web back with it.
-- Stops if any live_purchase submission exists: approved ones already paid the proof action and filled slot 09, and the old
-- constraints cannot hold those rows. Missions of that kind (the 이윤미 seed and any made in the admin screen) are removed once nothing
-- refers to them.
begin;
set local lock_timeout = '5s';
do $$ begin
  if exists (select 1 from public.certification_submissions where proof_type = 'live_purchase') then
    raise exception 'LIVE_PURCHASE_SUBMISSIONS_EXIST'; end if;
end $$;

delete from public.certification_missions m where m.proof_type = 'live_purchase'
  and not exists (select 1 from public.certification_uploads u where u.mission_id = m.id)
  and not exists (select 1 from public.certification_reward_revisions r where r.mission_id = m.id);
do $$ begin
  if exists (select 1 from public.certification_missions where proof_type = 'live_purchase') then
    raise exception 'LIVE_PURCHASE_MISSIONS_IN_USE'; end if;
end $$;

alter table public.certification_missions drop constraint certification_mission_proof_type;
alter table public.certification_missions add constraint certification_mission_proof_type
  check (proof_type is null or proof_type in ('membership','purchase','receipt','ticket','donation','funding','kyaa_payment','sns_post'));
alter table public.certification_submissions drop constraint certification_submission_proof_type;
alter table public.certification_submissions add constraint certification_submission_proof_type
  check (proof_type is null or proof_type in ('membership','purchase','receipt','ticket','donation','funding','kyaa_payment','sns_post'));

do $rollback$
declare
  definition text;
  targets constant text[] := array[
    'public.submit_certification_proof(uuid,uuid,text,uuid,boolean,boolean,text[],uuid,text,boolean,text)',
    'public.save_admin_certification_mission_v3(uuid,uuid,uuid,uuid,uuid,text,bigint,text,text,text,text,text,text,text,timestamptz,timestamptz,smallint,bigint,public.social_platform,text,text)'];
  needle constant text := $n$('membership','purchase','receipt','ticket','donation','funding','kyaa_payment','sns_post','live_purchase')$n$;
  original constant text := $r$('membership','purchase','receipt','ticket','donation','funding','kyaa_payment','sns_post')$r$;
  i integer;
begin
  for i in 1 .. array_length(targets, 1) loop
    select pg_catalog.pg_get_functiondef(targets[i]::regprocedure) into definition;
    if (length(definition) - length(replace(definition, needle, ''))) / length(needle) <> 1 then
      raise exception 'LIVE_PURCHASE_ROLLBACK_CONTRACT_CHANGED %', targets[i];
    end if;
    execute replace(definition, needle, original);
  end loop;
end $rollback$;

notify pgrst, 'reload schema';
commit;
