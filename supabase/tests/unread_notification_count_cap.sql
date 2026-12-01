-- PERF-ME-SUMMARY-NOTIF-1201 (20270118300000). Synthetic data only, disposable database as a superuser (track_functions); all rolled back.
begin;
create function pg_temp.expect(ok boolean,label text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'FAIL %',label; end if; raise notice 'PASS %',label; end $$;
-- The count as it was before the cap: every unread row through the same permission function.
create function pg_temp.exact(p_owner uuid) returns integer language sql stable as $$
  select count(*)::integer from public.fan_notifications n where n.app_user_id=p_owner and n.read_at is null
    and public.fan_web_notification_path(p_owner,n.id) is not null $$;
create function pg_temp.same(p_owner uuid,p_expected integer,label text) returns void language plpgsql as $$
declare e integer:=pg_temp.exact(p_owner); c integer:=public.count_owned_web_notifications(p_owner);
begin
  perform pg_temp.expect(e=p_expected and c=least(p_expected,100),format('%s: visible=%s counted=%s (expected visible %s)',label,e,c,p_expected));
end $$;
create function pg_temp.publish(p_id uuid,p_celebrity uuid,p_slug text,p_visibility text) returns void language plpgsql as $$
begin
  insert into public.celebrity_notices(id,celebrity_id,slug,post_type,visibility) values(p_id,p_celebrity,p_slug,'notice',p_visibility);
  insert into public.celebrity_notice_localizations(notice_id,locale,title,body_json)
    values(p_id,'ko','제목','{"type":"doc","content":[{"type":"paragraph"}]}'),(p_id,'en','Title','{"type":"doc","content":[{"type":"paragraph"}]}');
  update public.celebrity_notices set publication_status='published',published_at=now(),ever_published_at=now(),revision=revision+1 where id=p_id;
end $$;
-- Rows that always open for an active owner (the delivery-blocked notice goes to /settings).
create function pg_temp.visible_rows(p_owner uuid,p_prefix text,p_count integer) returns void language sql as $$
  insert into public.fan_notifications(app_user_id,kind,source_key,scheduled_for,deep_link,payload,web_only)
  select p_owner,'email_delivery_blocked',p_prefix||g,now()-interval '1 minute','/settings','{"schemaVersion":1}'::jsonb,true from generate_series(1,p_count) g $$;
alter table public.fan_passports drop constraint if exists fan_passports_exactly_one_chain_lane;
do $$
declare c uuid:=gen_random_uuid(); page uuid:=gen_random_uuid(); quiz uuid:=gen_random_uuid(); attempt uuid; pass uuid; slug text;
  holder uuid:=gen_random_uuid(); member uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid(); bulk uuid:=gen_random_uuid(); noisy uuid:=gen_random_uuid();
  public_notice uuid:=gen_random_uuid(); members_notice uuid:=gen_random_uuid(); calls_before bigint; calls_after bigint; i integer; copied record;
begin
  insert into public.app_users(id,privy_user_id,verified_email)
    select x,'did:privy:unc-'||x,x||'@example.test' from unnest(array[holder,member,outsider,bulk,noisy]) x;
  slug:='unc-'||substr(c::text,1,8);
  insert into public.celebrities(id,slug,status,image_url,published_at,roles,primary_role) values(c,slug,'published','/images/creator.webp',now(),'{creator}','creator');
  insert into public.celebrity_localizations(celebrity_id,locale,name,summary,image_alt) values(c,'ko','시험','소개','사진'),(c,'en','Test','Intro','Photo');
  insert into public.group_pages(id,kind,celebrity_id,name) values(page,'fan',c,'시험 팬페이지');
  -- Quiz publication needs three questions; this test is not about quizzes.
  alter table public.celebrity_quizzes disable trigger user;
  insert into public.celebrity_quizzes(id,celebrity_id,version,status,published_at) values(quiz,c,1,'published',now());
  insert into public.quiz_attempts(id,app_user_id,celebrity_id,quiz_id,quiz_version,idempotency_key,status,score,submitted_at)
    values(gen_random_uuid(),holder,c,quiz,1,gen_random_uuid(),'passed',3,now()) returning id into attempt;
  insert into public.quiz_passes(id,app_user_id,celebrity_id,winning_attempt_id) values(gen_random_uuid(),holder,c,attempt) returning id into pass;
  insert into public.fan_passports(id,app_user_id,celebrity_id,quiz_pass_id) values(gen_random_uuid(),holder,c,pass);
  insert into public.group_memberships(page_id,app_user_id,role) values(page,member,'member') on conflict do nothing;

  -- 1. Real flow: published notices reach their recipients; the count equals the old count.
  perform pg_temp.publish(public_notice,c,'unc-public','public');
  perform pg_temp.publish(members_notice,c,'unc-members','members');
  perform public.fan_web_drain_notification_intents(u,100) from unnest(array[holder,member,outsider]) u;
  -- A member is not a passport holder, so this row is written directly to stand for any row delivered while the member could open it.
  insert into public.fan_notifications(app_user_id,kind,source_key,scheduled_for,deep_link,payload,web_only)
    values(member,'official_post','unc-member-row',now(),'/my',jsonb_build_object('targetType','notice','targetId',members_notice,'revision',2),true);
  update public.fan_notifications set scheduled_for=now()-interval '1 minute' where app_user_id in(holder,member);
  perform pg_temp.same(holder,2,'passport holder sees both notices');
  perform pg_temp.same(member,1,'page member sees the members-only notice');

  -- 2. A row that points at content the owner may not open is never counted (non-holder, non-member).
  insert into public.fan_notifications(app_user_id,kind,source_key,scheduled_for,deep_link,payload,web_only)
    values(outsider,'official_post','unc-outsider-row',now()-interval '1 minute','/my',jsonb_build_object('targetType','notice','targetId',members_notice,'revision',2),true);
  perform pg_temp.same(outsider,0,'outsider row for members-only notice is not counted');

  -- 3. Visible when written is not enough: access can be lost afterwards, and the unread row must drop out of the count.
  delete from public.group_memberships where page_id=page and app_user_id=member;
  perform pg_temp.expect((select count(*) from public.fan_notifications where app_user_id=member and read_at is null)=1,'row is still stored unread after leaving');
  perform pg_temp.same(member,0,'after leaving the page the stored row is not counted');
  update public.celebrity_notices set publication_status='draft',published_at=null where id=public_notice;
  perform pg_temp.same(holder,1,'unpublished notice is not counted');

  -- 4. Superseded, not yet due, another owner's source and a disabled owner.
  perform pg_temp.visible_rows(holder,'unc-extra:',3);
  perform pg_temp.same(holder,4,'three more visible rows');
  update public.fan_notifications set superseded_at=now() where app_user_id=holder and source_key='unc-extra:1';
  update public.fan_notifications set scheduled_for=now()+interval '1 day' where app_user_id=holder and source_key='unc-extra:2';
  update public.fan_notifications set read_at=now() where app_user_id=holder and source_key='unc-extra:3';
  perform pg_temp.same(holder,1,'superseded, future and read rows are not counted');

  -- 5. The cap: exact below 100, 100 from 100 up.
  perform pg_temp.visible_rows(bulk,'unc-bulk:',99);
  perform pg_temp.same(bulk,99,'99 is exact');
  perform pg_temp.visible_rows(bulk,'unc-bulk-b:',1);
  perform pg_temp.same(bulk,100,'100 is exact');
  perform pg_temp.visible_rows(bulk,'unc-bulk-c:',1);
  perform pg_temp.same(bulk,101,'101 is reported as 100');
  perform pg_temp.visible_rows(bulk,'unc-bulk-d:',49);
  perform pg_temp.same(bulk,150,'150 is reported as 100');
  perform pg_temp.expect((public.get_owned_my_fan_activity(bulk,'ko',now())->>'unreadNotificationCount')::int=100,'MY summary carries the capped count');
  perform pg_temp.expect((public.get_owned_my_fan_activity_with_stages(bulk,'ko',now())->>'unreadNotificationCount')::int=100,'MY summary with stages carries the capped count');

  -- 6. The work is bounded: with 150 visible unread rows the permission function runs 100 times, not 150.
  set local track_functions='all';
  select coalesce(sum(calls),0) into calls_before from pg_stat_xact_user_functions where schemaname='public' and funcname='fan_web_notification_path';
  perform public.count_owned_web_notifications(bulk);
  select coalesce(sum(calls),0) into calls_after from pg_stat_xact_user_functions where schemaname='public' and funcname='fan_web_notification_path';
  perform pg_temp.expect(calls_after-calls_before=100,format('permission checks for 150 visible rows: %s',calls_after-calls_before));

  -- 7. Invisible rows never fill the cap: 200 hidden rows stored before and after 3 visible ones still give 3.
  insert into public.fan_notifications(app_user_id,kind,source_key,scheduled_for,deep_link,payload,web_only)
    select noisy,'official_post','unc-hidden-a:'||g,now()-interval '1 minute','/my',jsonb_build_object('targetType','notice','targetId',members_notice,'revision',2),true from generate_series(1,100) g;
  perform pg_temp.visible_rows(noisy,'unc-noisy:',3);
  insert into public.fan_notifications(app_user_id,kind,source_key,scheduled_for,deep_link,payload,web_only)
    select noisy,'official_post','unc-hidden-b:'||g,now()-interval '1 minute','/my',jsonb_build_object('targetType','notice','targetId',members_notice,'revision',2),true from generate_series(1,100) g;
  perform pg_temp.same(noisy,3,'200 hidden rows do not use up the cap');

  update public.app_users set status='disabled' where id=bulk;
  perform pg_temp.same(bulk,0,'disabled owner counts nothing');
end $$;
do $$ begin
  perform pg_temp.expect(has_function_privilege('service_role','public.count_owned_web_notifications(uuid)','execute')
    and not has_function_privilege('anon','public.count_owned_web_notifications(uuid)','execute')
    and not has_function_privilege('authenticated','public.count_owned_web_notifications(uuid)','execute'),'execute stays service_role only');
end $$;
rollback;
select 'unread notification count cap PASS' as result;
