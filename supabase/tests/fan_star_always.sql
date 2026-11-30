-- STAR-ALWAYS-1129: every way of becoming a fan makes the star, and a backfilled star pays and announces nothing.
-- Run only against a database that has every migration. Everything is rolled back.
begin;

create function pg_temp.assert(ok boolean,message text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'FAN_STAR_TEST: %',message; end if; end $$;
create function pg_temp.stars(p_user uuid,p_creator uuid) returns bigint language sql as $$
  select count(*) from public.fan_reactions where app_user_id=p_user and celebrity_id=p_creator $$;
create function pg_temp.user_with_wallet(p_n integer,p_wallet boolean default true) returns uuid language plpgsql as $$
declare id uuid:=('57a40000-0000-4000-8000-'||lpad(p_n::text,12,'0'))::uuid;
begin
  insert into public.app_users(id,privy_user_id,verified_email,status)
    values(id,'did:privy:fan-star-'||p_n,'fan-star-'||p_n||'@byus.test','active');
  if p_wallet then
    insert into public.user_wallets(app_user_id,chain_id,address,provider,wallet_type)
      values(id,91342,'0x57a4'||lpad(to_hex(p_n),36,'0'),'privy','embedded');
  end if;
  return id;
end $$;
-- A real quiz submission with every answer right, which issues the passport.
create function pg_temp.pass_quiz(p_user uuid,p_creator uuid,p_quiz uuid,p_n integer) returns jsonb language plpgsql as $$
declare attempt uuid:=('57a47000-0000-4000-8000-'||lpad(p_n::text,12,'0'))::uuid;
  passport_stamp uuid:=('57a48000-0000-4000-8000-'||lpad(p_n::text,12,'0'))::uuid; snapshot uuid; question record;
begin
  insert into public.quiz_attempts(id,app_user_id,celebrity_id,quiz_id,quiz_version,idempotency_key)
    values(attempt,p_user,p_creator,p_quiz,1,extensions.gen_random_uuid());
  for question in select * from public.celebrity_quiz_questions where quiz_id=p_quiz order by position loop
    snapshot:=extensions.gen_random_uuid();
    insert into public.quiz_attempt_questions(id,attempt_id,quiz_id,source_question_id,position,prompt_ko,prompt_en)
      values(snapshot,attempt,p_quiz,question.id,question.position,question.prompt_ko,question.prompt_en);
    insert into public.quiz_attempt_options(id,attempt_question_id,source_question_id,source_option_id,position,label_ko,label_en,is_correct)
      select extensions.gen_random_uuid(),snapshot,question.id,o.id,o.position,o.label_ko,o.label_en,o.is_correct
        from public.celebrity_quiz_options o where o.question_id=question.id;
    insert into public.quiz_attempt_answers(attempt_id,attempt_question_id,selected_option_id)
      select attempt,snapshot,o.id from public.quiz_attempt_options o where o.attempt_question_id=snapshot and o.is_correct;
  end loop;
  return public.submit_owned_quiz_attempt(p_user,attempt,passport_stamp,
    'byus:passport:v1:'||p_user::text||':fan-star-test-creator',
    '0x'||encode(extensions.digest('fan-star-passport:'||p_n,'sha256'),'hex'),
    'byus:stamp:v1:'||passport_stamp::text,'0x'||encode(extensions.digest('fan-star-stamp:'||p_n,'sha256'),'hex'));
end $$;

do $$
declare
  creator uuid:='57a41000-0000-4000-8000-000000000001';
  brand uuid:='57a41000-0000-4000-8000-000000000002';
  quiz uuid:='57a42000-0000-4000-8000-000000000001';
  live uuid:='57a49000-0000-4000-8000-000000000001';
  live_stamp uuid:='57a49000-0000-4000-8000-000000000002';
  quiz_fan uuid; join_fan uuid; walletless uuid; artist uuid; manager uuid; legacy uuid; favorite_fan uuid; broken_fan uuid; reserve_fan uuid;
  fan_page uuid; brand_page uuid; issued_passport uuid; question uuid;
  result jsonb; tickets_before bigint; alerts_before bigint; events_before bigint; orphan_jobs bigint;
  template_live public.live_events%rowtype; observed timestamptz:=clock_timestamp();
  past timestamptz:=timestamptz '2026-11-18 12:00+09'; marker timestamptz:=transaction_timestamp(); backfill_id uuid:=extensions.gen_random_uuid();
  day_start timestamptz:=(date_trunc('day',now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul');
begin
  insert into public.celebrities(id,slug,status,image_url,published_at,roles,primary_role) values
    (creator,'fan-star-test-creator','published','/fan-star.webp',now(),'{artist}','idol'),
    (brand,'fan-star-test-brand','published','/fan-star.webp',now(),'{artist}','idol');
  select id into fan_page from public.group_pages where celebrity_id=creator;
  if fan_page is null then
    insert into public.group_pages(kind,name,status,celebrity_id) values('fan','fan star test','published',creator) returning id into fan_page;
  end if;
  select id into brand_page from public.group_pages where celebrity_id=brand;
  if brand_page is null then
    insert into public.group_pages(kind,name,status,celebrity_id) values('brand','fan star test brand','published',brand) returning id into brand_page;
  end if;

  quiz_fan:=pg_temp.user_with_wallet(1); join_fan:=pg_temp.user_with_wallet(2); walletless:=pg_temp.user_with_wallet(3,false);
  artist:=pg_temp.user_with_wallet(4); manager:=pg_temp.user_with_wallet(5); legacy:=pg_temp.user_with_wallet(6);
  favorite_fan:=pg_temp.user_with_wallet(7,false); broken_fan:=pg_temp.user_with_wallet(8); reserve_fan:=pg_temp.user_with_wallet(9);

  -- 1) A real quiz submission issues the passport; the same transaction makes the star and attaches its stamp.
  insert into public.celebrity_quizzes(id,celebrity_id,version,status,published_at) values(quiz,creator,1,'draft',null);
  for i in 1..3 loop
    question:=('57a43000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid;
    insert into public.celebrity_quiz_questions(id,quiz_id,position,prompt_ko,prompt_en) values(question,quiz,i,'질문 '||i,'Question '||i);
    insert into public.celebrity_quiz_options(id,question_id,position,label_ko,label_en,is_correct) values
      (extensions.gen_random_uuid(),question,1,'정답','Correct',true),(extensions.gen_random_uuid(),question,2,'오답','Wrong',false);
  end loop;
  update public.celebrity_quizzes set status='published',published_at=now() where id=quiz;
  result:=pg_temp.pass_quiz(quiz_fan,creator,quiz,1);
  select id into issued_passport from public.fan_passports where app_user_id=quiz_fan and celebrity_id=creator;
  perform pg_temp.assert(issued_passport is not null,'quiz submission issued no passport');
  perform pg_temp.assert(pg_temp.stars(quiz_fan,creator)=1,'passport did not make the star');
  perform pg_temp.assert(exists(select 1 from public.fan_reactions r where r.app_user_id=quiz_fan and r.celebrity_id=creator
    and r.backfilled_at is null and r.completed_at>=marker and r.business_status='completed'
    and (r.blockchain_job_id is not null or r.fan_action_outbox_id is not null)),'new star is not a normal queued star');
  perform pg_temp.assert(exists(select 1 from public.first_reaction_stamps s where s.app_user_id=quiz_fan and s.celebrity_id=creator
    and s.passport_id=issued_passport),'first like stamp is not attached to the passport');

  -- Pressing the button afterwards changes nothing.
  result:=public.react_to_creator(quiz_fan,creator,extensions.gen_random_uuid(),extensions.gen_random_uuid(),'0x'||repeat('d',64));
  perform pg_temp.assert(result->>'created'='false' and pg_temp.stars(quiz_fan,creator)=1,'a second star was made');

  -- 2) A real live reservation by someone who already held a passport but had no star (the pre-existing case).
  alter table public.fan_passports disable trigger zzzz_fan_star;
  perform pg_temp.pass_quiz(reserve_fan,creator,quiz,2);
  alter table public.fan_passports enable trigger zzzz_fan_star;
  perform pg_temp.assert(pg_temp.stars(reserve_fan,creator)=0,'legacy passport holder already has a star');
  select * into template_live from public.live_events where publication_status='published' and live_type='general' order by created_at,id limit 1;
  if template_live.id is null then
    raise notice 'FAN_STAR_TEST: no published live to copy, reservation case NOT RUN';
  else
    insert into public.live_events select (jsonb_populate_record(null::public.live_events,to_jsonb(template_live)||jsonb_build_object(
      'id',live,'slug','fan-star-test-live','celebrity_id',creator,
      'starts_at',observed+interval '1 hour','ends_at',observed+interval '2 hours',
      'reservation_opens_at',observed-interval '1 hour','reservation_closes_at',observed+interval '30 minutes',
      'attendance_valid_from',observed-interval '1 hour','attendance_valid_until',observed+interval '3 hours',
      'publication_status','draft','published_at',null,'ever_published_at',null,'created_at',observed,'updated_at',observed))).*;
    insert into public.live_event_localizations(live_event_id,locale,title,summary,hero_alt)
      select live,l,'Fan star live','Fan star live','Fan star live' from (values('ko'::public.content_locale),('en'::public.content_locale)) v(l);
    update public.live_events set publication_status='published',published_at=observed,ever_published_at=observed where id=live;
    insert into public.live_reward_setting_revisions(live_event_id,revision,policy_version,lifecycle_status,
      mission_score,mission_ticket,journey_bonus_ticket,correlation_id,published_at)
      select live,2,a.policy_version,'published',1,1,0,extensions.gen_random_uuid(),observed from public.reward_policy_activation a where a.singleton;
    perform public.reserve_owned_live_event(reserve_fan,live,extensions.gen_random_uuid(),live_stamp,
      'byus:stamp:v1:'||live_stamp::text,'0x'||encode(extensions.digest('fan-star-reservation','sha256'),'hex'));
    perform pg_temp.assert(pg_temp.stars(reserve_fan,creator)=1,'a live reservation did not make the star');
    raise notice 'FAN_STAR_TEST: reservation case ran';
  end if;

  -- 3) Joining a brand page without a passport.
  insert into public.group_memberships(page_id,app_user_id) values(brand_page,join_fan) on conflict do nothing;
  perform pg_temp.assert(pg_temp.stars(join_fan,brand)=1,'page join did not make the star');

  -- 4) An artist account bound to the page and a manager are not fans.
  insert into public.group_artist_bindings(page_id,app_user_id,verified_by)
    select fan_page,artist,a.id from public.admin_allowlist a limit 1;
  if found then
    insert into public.group_memberships(page_id,app_user_id) values(fan_page,artist);
    perform pg_temp.assert(pg_temp.stars(artist,creator)=0,'an artist account starred its own page');
    raise notice 'FAN_STAR_TEST: artist case ran';
  else
    raise notice 'FAN_STAR_TEST: no admin_allowlist row, artist case NOT RUN';
  end if;
  insert into public.group_memberships(page_id,app_user_id,role) values(fan_page,manager,'manager');
  perform pg_temp.assert(pg_temp.stars(manager,creator)=0,'a manager row made a star');

  -- 5) Without a wallet the join still works and no star is made; naming the favorite later, with a wallet, makes it.
  insert into public.group_memberships(page_id,app_user_id) values(brand_page,walletless),(brand_page,favorite_fan);
  perform pg_temp.assert(pg_temp.stars(walletless,brand)=0 and exists(select 1 from public.group_memberships
    where page_id=brand_page and app_user_id=walletless),'a walletless join broke or made a star');
  insert into public.user_wallets(app_user_id,chain_id,address,provider,wallet_type)
    values(favorite_fan,91342,'0x57a4'||lpad('f7',36,'0'),'privy','embedded');
  insert into public.fan_profile_public_fields(app_user_id,favorite_celebrity_id) values(favorite_fan,brand);
  perform pg_temp.assert(pg_temp.stars(favorite_fan,brand)=1,'naming a favorite did not make the star');
  update public.fan_profile_public_fields set favorite_celebrity_id=brand,bio='hi' where app_user_id=favorite_fan;
  perform pg_temp.assert(pg_temp.stars(favorite_fan,brand)=1,'saving the profile again made a second star');

  -- 6) A star that fails never fails the join, and leaves no queued job behind.
  select count(*) into orphan_jobs from public.blockchain_jobs j where j.entity_type='reaction'
    and not exists(select 1 from public.fan_reactions r where r.blockchain_job_id=j.id);
  create function pg_temp.reject_star() returns trigger language plpgsql as $f$ begin raise exception 'FORCED_STAR_FAILURE'; end $f$;
  create trigger fan_star_test_reject before insert on public.fan_reactions for each row execute function pg_temp.reject_star();
  insert into public.group_memberships(page_id,app_user_id) values(brand_page,broken_fan);
  perform pg_temp.assert(exists(select 1 from public.group_memberships where page_id=brand_page and app_user_id=broken_fan)
    and pg_temp.stars(broken_fan,brand)=0, 'a failed star broke the join');
  perform pg_temp.assert((select count(*) from public.blockchain_jobs j where j.entity_type='reaction'
    and not exists(select 1 from public.fan_reactions r where r.blockchain_job_id=j.id))=orphan_jobs,'a failed star left a job behind');
  drop trigger fan_star_test_reject on public.fan_reactions;

  -- 7) A backfilled star: past time, mark set, queued like any other, and invisible to rewards, alerts and product events.
  insert into public.telegram_alert_settings(singleton,enabled,chat_id,activated_at) values(true,true,'-1','2026-01-01')
    on conflict(singleton) do update set enabled=true,chat_id='-1',activated_at='2026-01-01';
  insert into public.fan_ticket_activity_policy(celebrity_id,enabled,activated_at) values(creator,true,'2026-01-01')
    on conflict(celebrity_id) do update set enabled=true;
  select count(*) into tickets_before from public.fan_ticket_ledger where app_user_id=legacy;
  select count(*) into alerts_before from public.telegram_alert_outbox where kind='reaction_completed';
  select count(*) into events_before from public.fan_product_events where app_user_id=legacy and event_name='reaction_completed';
  result:=public.fan_star_create(legacy,creator,backfill_id,extensions.gen_random_uuid(),
    '0x'||encode(extensions.digest('byus:reaction:v1:'||backfill_id::text,'sha256'),'hex'),past,marker);
  perform pg_temp.assert(result->>'created'='true' and exists(select 1 from public.fan_reactions where id=backfill_id
    and completed_at=past and backfilled_at=marker and completed_at<day_start),'backfilled star has the wrong time or mark');
  perform pg_temp.assert((select count(*) from public.fan_ticket_ledger where app_user_id=legacy)=tickets_before
    and not exists(select 1 from public.fan_ticket_activity_sources(legacy,creator) s where s.action_key='reaction'),
    'backfilled star paid or can still be paid a ticket');
  perform pg_temp.assert((select count(*) from public.telegram_alert_outbox where kind='reaction_completed')=alerts_before,
    'backfilled star raised an operator alert');
  perform pg_temp.assert((select count(*) from public.fan_product_events where app_user_id=legacy and event_name='reaction_completed')=events_before,
    'backfilled star recorded a product event');
  begin
    update public.fan_reactions set backfilled_at=null where id=backfill_id;
    raise exception 'FAN_STAR_TEST: the backfill mark could be removed';
  exception when others then
    if sqlerrm<>'fan reaction is append-only' then raise; end if;
  end;

  -- A live star still alerts, so the checks above are not empty.
  select count(*) into alerts_before from public.telegram_alert_outbox where kind='reaction_completed';
  insert into public.group_memberships(page_id,app_user_id) values(brand_page,legacy);
  insert into public.group_memberships(page_id,app_user_id) values(brand_page,manager);
  perform pg_temp.assert((select count(*) from public.telegram_alert_outbox where kind='reaction_completed')=alerts_before+2,
    'a live star no longer raises the operator alert');

  -- 8) The four triggers are enabled, and the one function they call goes through react_to_creator.
  perform pg_temp.assert((select count(*) from pg_trigger t join pg_proc p on p.oid=t.tgfoid
    where t.tgname='zzzz_fan_star' and p.proname='fan_star_on_fan_entry' and t.tgenabled='O'
    and t.tgrelid in ('public.fan_passports'::regclass,'public.live_reservations'::regclass,
      'public.group_memberships'::regclass,'public.fan_profile_public_fields'::regclass))=4,'a fan entry trigger is missing');
  perform pg_temp.assert(position('public.react_to_creator(' in (select prosrc from pg_proc
    where oid='public.ensure_fan_star(uuid,uuid)'::regprocedure))>0,'ensure_fan_star left the button path');

  -- 9) Internal functions are not callable by API roles.
  perform pg_temp.assert(not has_function_privilege('service_role','public.fan_star_create(uuid,uuid,uuid,uuid,text,timestamptz,timestamptz)','execute')
    and not has_function_privilege('service_role','public.ensure_fan_star(uuid,uuid)','execute')
    and has_function_privilege('service_role','public.react_to_creator(uuid,uuid,uuid,uuid,text)','execute'),'function privileges changed');

  -- 10) The undo removes an undispatched backfilled star with its queued job, keeps live stars, and leaves the guards on.
  select count(*) into alerts_before from public.fan_reactions where backfilled_at is null;
  result:=public.fan_star_backfill_undo();
  perform pg_temp.assert((result->>'deleted')::int>=1 and not exists(select 1 from public.fan_reactions where id=backfill_id)
    and not exists(select 1 from public.first_reaction_stamps where reaction_id=backfill_id)
    and not exists(select 1 from public.blockchain_jobs where entity_type='reaction' and entity_id=backfill_id),
    'undo left the backfilled star or its job');
  perform pg_temp.assert((select count(*) from public.fan_reactions where backfilled_at is null)=alerts_before,'undo removed a live star');
  perform pg_temp.assert((select count(*) from pg_trigger where tgname in ('first_reaction_stamps_immutable','fan_activities_append_only',
    'fan_reactions_business_immutable','fan_action_outbox_immutable','fan_action_occurrences_immutable') and tgenabled='O')=5,
    'undo left a guard off');
  perform pg_temp.assert(not has_function_privilege('service_role','public.fan_star_backfill_undo()','execute'),'undo is callable by the API');

  raise notice 'FAN_STAR_TEST_OK';
end $$;

rollback;
