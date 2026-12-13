-- Fixture for wallet_state_machine_scenarios.sh (WALLET-STATE-MACHINE-AUDIT-R2-1213). Disposable clean-chain DB only.
-- Unlike the one-transaction suites, this fixture COMMITS, because the scenarios start several database sessions at once.
-- Everything lives in schema wsm and is dropped by the script at the end.
do $$ begin if current_database()<>'byus_clean' or inet_server_addr() is not null then raise exception 'Disposable Unixsocket byus_clean required'; end if; end $$;

drop schema if exists wsm cascade;
create schema wsm;

update public.group_wallet_release set enabled = true, write_fenced = false, legacy_writers_verified = true,
  migration_evidence_sha256 = repeat('c',64), rewards_start_on = current_date;
update public.dukjil_policy_versions set status='active', effective_from=now()-interval '1 hour', activated_at=now() where version=1 and status<>'active';

create table wsm.world(k text primary key, v uuid not null);

-- One creator with a published profile, one active receipt mission, two admins (the two "tabs" of the approval race).
create function wsm.world_setup() returns void language plpgsql as $$
declare c uuid := extensions.gen_random_uuid(); m uuid := extensions.gen_random_uuid(); rr uuid := extensions.gen_random_uuid();
  a1 uuid := extensions.gen_random_uuid(); a2 uuid := extensions.gen_random_uuid(); n integer;
begin
  insert into public.celebrities(id,slug,status,image_url,published_at,roles,primary_role) values(c,'wsm-'||substr(c::text,1,8),'draft','/d.webp',null,'{artist}','idol');
  insert into public.celebrity_localizations(celebrity_id,locale,name,summary,image_alt) values(c,'ko','WSM','WSM','WSM'),(c,'en','WSM','WSM','WSM');
  update public.celebrities set status='published' where id=c;
  insert into public.app_users(id,privy_user_id,verified_email,status) values
    (a1,'did:privy:wsm-admin-1-'||a1,'wsm-admin-1-'||a1||'@byus.test','active'),(a2,'did:privy:wsm-admin-2-'||a2,'wsm-admin-2-'||a2||'@byus.test','active');
  insert into public.admin_allowlist(email,role,active) values('wsm-admin-1-'||a1||'@byus.test','admin',true),('wsm-admin-2-'||a2||'@byus.test','admin',true);
  insert into public.certification_missions(id,celebrity_id,immutable_key,status,category,title_ko,title_en,description_ko,description_en,instructions_ko,instructions_en,opens_at,closes_at,activated_at,proof_type)
    values(m,c,'wsm-receipt-'||m,'active','영수증','영수증 인증','Receipt proof','설명','Description','지침','Instructions',now()-interval '1 hour',now()+interval '30 days',now(),'receipt');
  insert into public.certification_reward_revisions(id,mission_id,revision,policy_version,score_points,ticket_amount,actor_app_user_id,actor_admin_allowlist_id,correlation_id)
    values(rr,m,1,1,0,0,a1,(select id from public.admin_allowlist where email='wsm-admin-1-'||a1||'@byus.test'),extensions.gen_random_uuid());
  insert into wsm.world values('celebrity',c),('mission',m),('admin1',a1),('admin2',a2);
end $$;

create function wsm.w(k text) returns uuid language sql stable as $$ select v from wsm.world where k=$1 $$;

create function wsm.mkuser() returns uuid language plpgsql as $$
declare u uuid := extensions.gen_random_uuid();
begin
  insert into public.app_users(id,privy_user_id,verified_email,status) values(u,'did:privy:wsm-'||u,'wsm-'||u||'@byus.test','active');
  insert into public.user_wallets(app_user_id,chain_id,address,provider,wallet_type)
    values(u,91342,'0x'||substr(replace(u::text,'-',''),1,32)||'dddddddd','privy','embedded');
  return u;
end $$;

-- An issued passport (a row the real flow makes through the chain jobs; the replica role skips only that machinery).
create function wsm.mkpass(u uuid) returns uuid language plpgsql as $$
declare j uuid := extensions.gen_random_uuid(); p uuid := extensions.gen_random_uuid();
begin
  set local session_replication_role = replica;
  insert into public.blockchain_jobs(id,entity_type,entity_id,operation_key,payload_version,payload)
    values(j,'passport',p,'wsm-pass-'||p,1,jsonb_build_object('recipient','0x'||lpad('1',40,'d'),'celebritySlug','wsm','passportId','0x'||repeat('1',64)));
  insert into public.fan_passports(id,app_user_id,celebrity_id,quiz_pass_id,blockchain_job_id) values(p,u,wsm.w('celebrity'),extensions.gen_random_uuid(),j);
  set local session_replication_role = origin;
  return p;
end $$;

create function wsm.mkupload(u uuid) returns uuid language plpgsql as $$
declare id uuid := extensions.gen_random_uuid(); m uuid := wsm.w('mission');
begin
  insert into public.certification_uploads(id,app_user_id,celebrity_id,mission_id,object_path,content_type,byte_size,width,height,sha256,expires_at)
    values(id,u,wsm.w('celebrity'),m,u||'/'||m||'/'||id||'.webp','image/webp',100,10,10,repeat('a',64),now() + interval '1 hour');
  return id;
end $$;

-- A member with a passport and one pending receipt proof with publish consent. Returns user, submission, revision, the upload to resubmit with.
create function wsm.proof_case(out u uuid, out sub uuid, out rev bigint) language plpgsql as $$
declare r jsonb;
begin
  u := wsm.mkuser(); perform wsm.mkpass(u);
  r := public.submit_certification_proof(u, wsm.w('celebrity'), 'receipt', wsm.mkupload(u), true, false, array['0123456789abcdef'],
    extensions.gen_random_uuid(), repeat('1',64), false, 'wsm one-liner');
  sub := (r->>'id')::uuid; rev := (r->>'revision')::bigint;
end $$;

-- What a proof approval leaves behind for one member: every effect of "approved" in one row.
create function wsm.proof_effects(p_user uuid, p_sub uuid, out status text, out revision bigint, out points bigint, out stamps integer, out titles integer, out posts integer, out audits integer)
language sql stable as $$
  select (select s.status::text from public.certification_submissions s where s.id=p_sub),
         (select s.review_revision from public.certification_submissions s where s.id=p_sub),
         public.group_wallet_balance(p_user,'fan_point'),
         (select count(*)::int from public.community_stamps where app_user_id=p_user and kind='proof'),
         (select count(*)::int from public.jjinfan_titles where app_user_id=p_user),
         (select count(*)::int from public.fan_posts where source_id=p_sub),
         (select count(*)::int from public.audit_logs where entity_type='certification_submission' and entity_id=p_sub::text and action like 'certification.proof.approved')
$$;
