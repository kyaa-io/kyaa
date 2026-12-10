-- Local disposable-database contract test for 20270120096100_proof_mission_legacy_submit_guard. Every change rolls back.
-- Needs one open proof mission without a membership platform (sns_post preferred) whose creator has a passport holder who never submitted it.
\set ON_ERROR_STOP on
begin;

do $$
declare
  m public.certification_missions; v_user uuid; v_slug text; v_upload uuid; v_result jsonb; v_href text; v_refused boolean := false; v_row public.certification_submissions;
begin
  select cm.* into m from public.certification_missions cm
   where cm.proof_type is not null and cm.membership_platform is null and cm.status = 'active' and cm.opens_at <= now() and cm.closes_at > now()
     and exists (select 1 from public.fan_passports p where p.celebrity_id = cm.celebrity_id and p.business_status = 'issued'
                  and public.fan_web_is_member(p.app_user_id, cm.celebrity_id)
                  and not exists (select 1 from public.certification_submissions s where s.app_user_id = p.app_user_id and s.mission_id = cm.id))
   order by (cm.proof_type = 'sns_post') desc, cm.id limit 1;
  if m.id is null then raise exception 'fixture: no open proof mission with an unused passport holder'; end if;
  select p.app_user_id into v_user from public.fan_passports p
   where p.celebrity_id = m.celebrity_id and p.business_status = 'issued' and public.fan_web_is_member(p.app_user_id, m.celebrity_id)
     and not exists (select 1 from public.certification_submissions s where s.app_user_id = p.app_user_id and s.mission_id = m.id)
   order by p.app_user_id limit 1;
  select slug into v_slug from public.celebrities where id = m.celebrity_id;
  -- a seeded mission may have no reward revision (missions saved from the admin screen always have one); the list and both submits read it
  set local session_replication_role = replica;
  insert into public.certification_reward_revisions(mission_id, revision, policy_version, score_points, ticket_amount, actor_app_user_id, actor_admin_allowlist_id, correlation_id)
    select m.id, 1, 1, 0, 0, v_user, gen_random_uuid(), gen_random_uuid()
     where not exists (select 1 from public.certification_reward_revisions r where r.mission_id = m.id);
  set local session_replication_role = origin;

  -- 1. the old submit path cannot store a row without a proof_type for a proof mission
  v_upload := gen_random_uuid();
  insert into public.certification_uploads(id, app_user_id, celebrity_id, mission_id, object_path, content_type, byte_size, width, height, sha256)
    values (v_upload, v_user, m.celebrity_id, m.id, 'test/' || v_upload::text, 'image/webp', 1000, 100, 100, repeat('a', 64));
  begin
    perform public.submit_owned_certification(v_user, m.id, gen_random_uuid(), jsonb_build_array(v_upload), null, null);
  exception when others then
    if sqlerrm <> 'CERTIFICATION_MISSION_UNAVAILABLE' then raise; end if;
    v_refused := true;
  end;
  if not v_refused then raise exception 'FAIL: the old submit stored a typeless row for a % mission', m.proof_type; end if;
  if exists (select 1 from public.certification_submissions s where s.app_user_id = v_user and s.mission_id = m.id) then
    raise exception 'FAIL: a row was left behind after the refusal'; end if;

  -- 2. the list sends the fan to the proof screen for that mission
  select item ->> 'actionHref' into v_href from jsonb_array_elements(public.get_public_certifications(v_slug, 'ko')) item where item ->> 'id' = m.id::text;
  if v_href is distinct from '/c/' || v_slug || '/proofs?type=' || m.proof_type || '&locale=ko' then raise exception 'FAIL: list link %', v_href; end if;

  -- 3. a proof row for the same mission is not refused by the guard
  insert into public.certification_submissions(app_user_id, celebrity_id, mission_id, mission_revision, reward_revision_id, reward_revision,
      reward_policy_version, reward_score_points, reward_ticket_amount, attempt_number, idempotency_key, request_hash, proof_type, publish_consent)
    select v_user, m.celebrity_id, m.id, m.revision, r.id, r.revision, r.policy_version, 0, 0, 1, gen_random_uuid(), repeat('b', 64), m.proof_type, false
      from public.certification_reward_revisions r where r.mission_id = m.id order by r.revision desc limit 1
    returning * into v_row;
  if v_row.id is null then raise exception 'FAIL: the proof row was not stored'; end if;
  delete from public.certification_submissions where id = v_row.id;

  -- 4. a mission with no proof type keeps the old flow: row stored, link unchanged
  set local session_replication_role = replica;
  update public.certification_missions set proof_type = null, proof_platform = null where id = m.id;
  set local session_replication_role = origin;
  v_result := public.submit_owned_certification(v_user, m.id, gen_random_uuid(), jsonb_build_array(v_upload), null, null);
  if not exists (select 1 from public.certification_submissions s where s.id = (v_result ->> 'id')::uuid and s.proof_type is null and s.status = 'pending') then
    raise exception 'FAIL: the old flow no longer stores a row for a mission without a proof type'; end if;
  select item ->> 'actionHref' into v_href from jsonb_array_elements(public.get_public_certifications(v_slug, 'ko')) item where item ->> 'id' = m.id::text;
  if v_href is distinct from '/c/' || v_slug || '/certifications/' || m.id::text || '?locale=ko' then raise exception 'FAIL: old list link %', v_href; end if;
end $$;

select 'PROOF_MISSION_LEGACY_SUBMIT_TEST PASS';
rollback;
