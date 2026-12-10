-- Local disposable-database contract test for 20270120098100_proof_mission_legacy_submit_guard. Every change rolls back.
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
  if v_href is distinct from '/c/' || v_slug || '/proofs?type=' || m.proof_type || '&mission=' || m.id::text || coalesce('&platform=' || m.proof_platform, '') || '&locale=ko' then raise exception 'FAIL: list link %', v_href; end if;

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

-- FB-1210-FRIEND-ADD-POINT-R4: a page with two SNS post missions. The list links each mission by its own id and network; the proof pressed
-- second in the screen's order (list_proof_missions: closing time, id) is stored on that mission, and its approval pays the SNS points.
-- Needs a published creator with a passport holder who has two SNS networks left without a proof there, and an admin account.
do $$
declare
  v_user uuid; v_celebrity uuid; v_slug text; v_admin uuid; v_first uuid := '00000000-0000-4000-8000-0000000000a1'; v_pressed uuid := '00000000-0000-4000-8000-0000000000a2';
  v_free text[]; v_other text; v_network text;
  v_upload uuid := gen_random_uuid(); v_listed jsonb; v_href text; v_result jsonb; v_row public.certification_submissions; v_points integer; v_expected integer;
begin
  select p.app_user_id, p.celebrity_id, c.slug, f.networks into v_user, v_celebrity, v_slug, v_free from public.fan_passports p
    join public.celebrities c on c.id = p.celebrity_id and c.status = 'published' and c.archived_at is null
    cross join lateral (select array_agg(n order by n) networks from unnest(array['instagram','threads','tiktok','x','youtube']) n
      where not exists (select 1 from public.dukjil_action_log l where l.app_user_id = p.app_user_id and l.action_key = 'subscription' and l.source_key = 'sns:' || p.celebrity_id::text || ':' || n)
        and not exists (select 1 from public.certification_submissions s join public.certification_missions sm on sm.id = s.mission_id
                         where s.app_user_id = p.app_user_id and s.celebrity_id = p.celebrity_id and s.proof_type = 'sns_post' and sm.proof_platform = n)) f
   where p.business_status = 'issued' and public.fan_web_is_member(p.app_user_id, p.celebrity_id) and cardinality(f.networks) >= 2
   order by p.app_user_id limit 1;
  select u.id into v_admin from public.admin_allowlist a join public.app_users u on u.verified_email = a.email and u.status = 'active' where a.active and a.role <> 'viewer' limit 1;
  if v_user is null or v_admin is null then raise exception 'fixture: no passport holder with two SNS networks left, or no admin account'; end if;
  v_other := v_free[1]; v_network := v_free[2];
  select (rules -> 'actions' -> 'subscription' ->> 'points')::integer into v_expected from public.dukjil_policy_versions where status = 'active' and effective_from <= now() order by effective_from desc limit 1;
  if coalesce(v_expected, 0) <= 0 then raise exception 'fixture: the active policy pays nothing for an SNS post'; end if;

  update public.certification_missions set status = 'closed', closed_at = now() where celebrity_id = v_celebrity and proof_type = 'sns_post' and status = 'active';
  insert into public.certification_missions(id, celebrity_id, immutable_key, status, category, title_ko, title_en, description_ko, description_en,
      instructions_ko, instructions_en, opens_at, closes_at, activated_at, proof_type, proof_platform)
    select x.id, v_celebrity, 'r4-test-sns-' || x.platform, 'active', 'SNS', x.platform, x.platform, 't', 't', 't', 't', now() - interval '1 day', now() + interval '1 day', now(), 'sns_post', x.platform
      from (values (v_first, v_other), (v_pressed, v_network)) x(id, platform);
  set local session_replication_role = replica;
  insert into public.certification_reward_revisions(mission_id, revision, policy_version, score_points, ticket_amount, actor_app_user_id, actor_admin_allowlist_id, correlation_id)
    select x, 1, 1, 0, 0, v_user, gen_random_uuid(), gen_random_uuid() from unnest(array[v_first, v_pressed]) x;
  set local session_replication_role = origin;

  -- the screen's own order puts the other mission first: a link carrying the kind alone would send the proof there
  select public.list_proof_missions(v_user, v_celebrity, date_trunc('month', now())) -> 'missions' into v_listed;
  if (select array_agg(item ->> 'id' order by ord) from jsonb_array_elements(v_listed) with ordinality t(item, ord) where item ->> 'proofType' = 'sns_post')
       is distinct from array[v_first::text, v_pressed::text] then raise exception 'FAIL: SNS post missions listed as %', v_listed; end if;
  select item ->> 'actionHref' into v_href from jsonb_array_elements(public.get_public_certifications(v_slug, 'ko')) item where item ->> 'id' = v_pressed::text;
  if v_href is distinct from '/c/' || v_slug || '/proofs?type=sns_post&mission=' || v_pressed::text || '&platform=' || v_network || '&locale=ko' then raise exception 'FAIL: pressed mission link %', v_href; end if;
  select item ->> 'actionHref' into v_href from jsonb_array_elements(public.get_public_certifications(v_slug, 'ko')) item where item ->> 'id' = v_first::text;
  if v_href is distinct from '/c/' || v_slug || '/proofs?type=sns_post&mission=' || v_first::text || '&platform=' || v_other || '&locale=ko' then raise exception 'FAIL: other mission link %', v_href; end if;

  -- the screen uploads the picture to the linked mission (POST /api/certifications/<mission>/uploads) and submits the kind; the proof lands on it
  insert into public.certification_uploads(id, app_user_id, celebrity_id, mission_id, object_path, content_type, byte_size, width, height, sha256)
    values (v_upload, v_user, v_celebrity, v_pressed, 'test/' || v_upload::text, 'image/webp', 1000, 100, 100, repeat('c', 64));
  v_result := public.submit_certification_proof(v_user, v_celebrity, 'sns_post', v_upload, false, null, array['0123456789abcdef'], gen_random_uuid(), repeat('d', 64));
  select * into v_row from public.certification_submissions where id = (v_result ->> 'id')::uuid;
  if v_row.mission_id is distinct from v_pressed or v_row.proof_type is distinct from 'sns_post' then raise exception 'FAIL: the proof was stored on mission % as %', v_row.mission_id, v_row.proof_type; end if;

  -- approval pays the SNS post points once, under the pressed mission's network
  perform public.review_certification_proof(v_admin, v_row.id, v_row.review_revision, 'approved');
  select points into v_points from public.dukjil_action_log where app_user_id = v_user and action_key = 'subscription' and source_key = 'sns:' || v_celebrity::text || ':' || v_network;
  if v_points is distinct from v_expected then raise exception 'FAIL: approval recorded % points, the policy pays %', v_points, v_expected; end if;
  if exists (select 1 from public.dukjil_action_log where app_user_id = v_user and action_key = 'subscription' and source_key = 'sns:' || v_celebrity::text || ':' || v_other) then
    raise exception 'FAIL: the other network was paid'; end if;
  raise notice 'TWO_SNS_MISSIONS first_listed=% pressed=% stored_on=% approved_points=%', v_other, v_network, v_row.mission_id, v_points;
end $$;

select 'PROOF_MISSION_LEGACY_SUBMIT_TEST PASS';
rollback;
