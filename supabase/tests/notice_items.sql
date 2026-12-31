-- Admin input of the items of an official post (LIFESTYLE-ADMIN-INPUT-1224): the public gate, the order, the audit trail.
begin;
do $$
declare
  actor uuid:=gen_random_uuid(); allow_id uuid:=gen_random_uuid(); viewer uuid:=gen_random_uuid(); viewer_allow uuid:=gen_random_uuid();
  creator uuid:=gen_random_uuid(); pub uuid; mem uuid; result jsonb; seen jsonb; ids uuid[]; failed boolean; before_count integer;
  doc jsonb:='{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"원문"}]}]}';
  verified_jacket jsonb; patch jsonb;
  jacket jsonb:='{"category":"fashion","name":"재킷","brand":"브랜드 A","linkUrl":"https://shop.example/a?utm_source=x"}';
  cafe jsonb:='{"category":"place","name":"카페","region":"성수동","address":"서울 성동구 1","lat":37.544,"lng":127.056}';
  lip jsonb:='{"category":"beauty","name":"립 밤"}';
begin
  insert into public.app_users(id,privy_user_id,verified_email) values(actor,'did:privy:notice-items','notice-items@example.test'),(viewer,'did:privy:notice-items-v','notice-items-v@example.test');
  insert into public.admin_allowlist(id,email,role,active) values(allow_id,'notice-items@example.test','operator',true),(viewer_allow,'notice-items-v@example.test','viewer',true);
  insert into public.celebrities(id,slug,status,image_url,published_at,roles,primary_role) values(creator,'notice-items','published','/images/qa.webp',now(),'{creator}','creator');
  insert into public.celebrity_localizations(celebrity_id,locale,name,summary,image_alt) values(creator,'ko','시험','소개','사진');
  pub:=public.save_admin_celebrity_notice(actor,allow_id,gen_random_uuid(),null,null,creator,'open-post',false,'원문',doc,'원문',doc,'artist_post','public');
  mem:=public.save_admin_celebrity_notice(actor,allow_id,gen_random_uuid(),null,null,creator,'members-post',false,'원문',doc,'원문',doc,'artist_post','members');
  perform public.set_admin_celebrity_notice_state(actor,allow_id,gen_random_uuid(),pub,(select revision from public.celebrity_notices where id=pub),'publish',null);
  perform public.set_admin_celebrity_notice_state(actor,allow_id,gen_random_uuid(),mem,(select revision from public.celebrity_notices where id=mem),'publish',null);

  -- A public item without the creator's confirmation is refused, and the refused save changes nothing (not even a revision or an audit line).
  begin
    perform public.save_notice_items(actor,allow_id,gen_random_uuid(),creator,pub,jsonb_build_array(jacket||'{"isPublic":true,"creatorConfirmed":false}'::jsonb));
    failed:=false;
  exception when others then failed:=sqlerrm='NOTICE_ITEM_CONFIRMATION_REQUIRED'; end;
  if not failed then raise exception 'a public item without confirmation was saved'; end if;
  if exists(select 1 from public.notice_items where notice_id=pub) or exists(select 1 from public.notice_item_revisions where notice_id=pub)
    or exists(select 1 from public.audit_logs where entity_id=pub::text and action='notice.items.saved') then raise exception 'a refused save left a trace'; end if;

  -- The table itself refuses it too, so no other writer can make an unconfirmed item public.
  begin
    insert into public.notice_items(notice_id,category,name,is_public) values(pub,'fashion','직접',true);
    failed:=false;
  exception when check_violation then failed:=true; end;
  if not failed then raise exception 'the table accepted a public item without confirmation'; end if;
  begin
    insert into public.notice_items(notice_id,category,name,region) values(pub,'fashion','직접','성수동');
    failed:=false;
  exception when check_violation then failed:=true; end;
  if not failed then raise exception 'the table accepted place fields on a non-place item'; end if;

  -- A viewer cannot write.
  begin
    perform public.save_notice_items(null,viewer_allow,gen_random_uuid(),creator,pub,jsonb_build_array(jacket));
    failed:=false;
  exception when others then failed:=true; end;
  if not failed then raise exception 'a viewer saved items'; end if;
  begin
    perform public.save_notice_items(viewer,viewer_allow,gen_random_uuid(),creator,pub,jsonb_build_array(jacket));
    failed:=false;
  exception when others then failed:=sqlerrm='viewer is read-only'; end;
  if not failed then raise exception 'a viewer saved items'; end if;

  -- Save three: the list order is the saved order; only the public + confirmed one reaches a fan.
  result:=public.save_notice_items(actor,allow_id,gen_random_uuid(),creator,pub,
    jsonb_build_array(jacket||'{"isPublic":true,"creatorConfirmed":true,"creatorConfirmedNote":"본인 확인 12/24"}'::jsonb, cafe||'{"creatorConfirmed":true}'::jsonb, lip||'{"isAd":true}'::jsonb));
  if (select array_agg(i->>'name' order by (i->>'sortOrder')::int) from jsonb_array_elements(result->'items') i) is distinct from array['재킷','카페','립 밤'] then raise exception 'saved order is wrong'; end if;
  seen:=public.read_notice_items(null,'notice-items','open-post','ko');
  if jsonb_array_length(seen->'items') is distinct from 1 or seen->'items'->0->>'name' is distinct from '재킷' or seen->'items'->0->>'linkUrl' is distinct from 'https://shop.example/a?utm_source=x'
    or seen->'items'->0 ? 'isPublic' or seen->'items'->0 ? 'creatorConfirmedNote' or seen->>'editedByKind' is distinct from 'kyaa' then raise exception 'the fan read is wrong: %', seen; end if;

  -- A photo needs the address it came from; a row without one reads exactly as before.
  if seen->'items'->0 ? 'imageUrl' then raise exception 'an item without a photo carries the photo key: %', seen; end if;
  select array_agg((i->>'id')::uuid order by (i->>'sortOrder')::int) into ids from jsonb_array_elements(result->'items') i;
  begin
    update public.notice_items set image_url='https://img.example/a.webp' where id=ids[1];
    failed:=false;
  exception when check_violation then failed:=true; end;
  if not failed then raise exception 'a photo without its source was accepted'; end if;
  update public.notice_items set image_url='https://img.example/a.webp', image_source_url='https://brand.example/a' where id=ids[1];
  seen:=public.read_notice_items(null,'notice-items','open-post','ko');
  if seen->'items'->0->>'imageUrl' is distinct from 'https://img.example/a.webp' or seen->'items'->0 ? 'imageSourceUrl' then raise exception 'the fan read of a photo is wrong: %', seen; end if;
  -- A save from a screen that does not know the photo fields keeps them.
  result:=public.save_notice_items(actor,allow_id,gen_random_uuid(),creator,pub,jsonb_build_array(jacket||jsonb_build_object('id',ids[1],'creatorConfirmed',true,'isPublic',true),
    cafe||jsonb_build_object('id',ids[2],'creatorConfirmed',true),lip||jsonb_build_object('id',ids[3],'isAd',true)));
  if result->'items'->0->>'imageSourceUrl' is distinct from 'https://brand.example/a' then raise exception 'a save without photo fields dropped the photo: %', result; end if;

  -- Move the last item to the front and publish the place: the order follows, ids are kept, the removed row is gone.
  select array_agg((i->>'id')::uuid order by (i->>'sortOrder')::int) into ids from jsonb_array_elements(result->'items') i;
  result:=public.save_notice_items(actor,allow_id,gen_random_uuid(),creator,pub,
    jsonb_build_array(lip||jsonb_build_object('id',ids[3],'isAd',true), cafe||jsonb_build_object('id',ids[2],'creatorConfirmed',true,'isPublic',true), jacket||jsonb_build_object('id',ids[1],'creatorConfirmed',true,'isPublic',true)));
  if (select array_agg((i->>'id')::uuid order by (i->>'sortOrder')::int) from jsonb_array_elements(result->'items') i) is distinct from array[ids[3],ids[2],ids[1]] then raise exception 'moved order is wrong'; end if;
  seen:=public.read_notice_items(null,'notice-items','open-post','ko');
  if (select array_agg(i->>'name' order by (i->>'sortOrder')::int) from jsonb_array_elements(seen->'items') i) is distinct from array['카페','재킷'] then raise exception 'the fan sees the wrong items: %', seen; end if;
  result:=public.save_notice_items(actor,allow_id,gen_random_uuid(),creator,pub,jsonb_build_array(jacket||jsonb_build_object('id',ids[1],'creatorConfirmed',true,'isPublic',true)));
  if (select count(*) from public.notice_items where notice_id=pub) <> 1 then raise exception 'a row left out of the list was kept'; end if;

  -- Un-ticking the confirmation hides the item again, and the confirmation time of an unchanged confirmation is kept.
  result:=public.save_notice_items(actor,allow_id,gen_random_uuid(),creator,pub,jsonb_build_array(jacket||jsonb_build_object('id',ids[1],'creatorConfirmed',false,'isPublic',false)));
  if jsonb_array_length(public.read_notice_items(null,'notice-items','open-post','ko')->'items') <> 0 then raise exception 'an unconfirmed item is still readable'; end if;
  if (select creator_confirmed_at from public.notice_items where id=ids[1]) is not null then raise exception 'the confirmation was kept after un-ticking'; end if;

  -- Audit trail: one revision and one audit line per accepted save (5), with before/after counts; none for the refused ones.
  if (select count(*) from public.notice_item_revisions where notice_id=pub) <> 5 then raise exception 'revision count is wrong'; end if;
  if (select count(*) from public.audit_logs where entity_id=pub::text and action='notice.items.saved' and actor_app_user_id=actor and actor_admin_allowlist_id=allow_id) <> 5 then raise exception 'audit count is wrong'; end if;
  if (select before_after_summary from public.audit_logs where entity_id=pub::text and action='notice.items.saved' order by id desc limit 1) is distinct from '{"before":1,"after":1}'::jsonb then raise exception 'audit summary is wrong'; end if;
  if (select jsonb_array_length(before_items)||'/'||jsonb_array_length(after_items) from public.notice_item_revisions where notice_id=pub order by id limit 1) is distinct from '0/3' then raise exception 'first revision is wrong'; end if;

  -- A creator item must round-trip through both generations of strict editors.
  verified_jacket:=jacket||jsonb_build_object('id',ids[1],'creatorConfirmed',true,'isPublic',true,'creatorConfirmedNote','test evidence');
  result:=public.save_notice_items(actor,allow_id,gen_random_uuid(),creator,pub,jsonb_build_array(verified_jacket||'{"sourceKind":"creator"}'::jsonb),true);
  if result#>>'{items,0,sourceKind}' is distinct from 'creator' then raise exception 'missing source'; end if;
  if public.read_admin_notice_items(actor,allow_id,creator,pub) is distinct from (result #- '{items,0,sourceKind}') then raise exception 'old read changed'; end if;
  result:=public.save_notice_items(actor,allow_id,gen_random_uuid(),creator,pub,jsonb_build_array(verified_jacket));
  if result->'items'->0 ? 'sourceKind' then raise exception 'old save leaked source'; end if;
  seen:=public.read_admin_notice_items(actor,allow_id,creator,pub,true);
  if seen#>>'{items,0,sourceKind}' is distinct from 'creator' then raise exception 'old save lost source'; end if;
  seen:=public.read_notice_items(null,'notice-items','open-post','ko');
  if seen#>'{items,0,verifiedByCreator}' is distinct from 'true'::jsonb then raise exception 'missing verification'; end if;
  if (select after_items#>>'{0,sourceKind}' from public.notice_item_revisions where notice_id=pub order by id desc limit 1) is distinct from 'creator' then raise exception 'revision lost source'; end if;

  for patch in select value from jsonb_array_elements(
    '[{"name":"다른 재킷","sourceKind":"creator"},{"brand":null},{"category":"beauty","creatorConfirmedNote":" test evidence "}]'
  ) loop
    begin
      perform public.save_notice_items(actor,allow_id,gen_random_uuid(),creator,pub,jsonb_build_array(verified_jacket||patch));
      raise exception 'stale evidence accepted: %', patch;
    exception when invalid_parameter_value then
      if sqlerrm <> 'NOTICE_ITEM_STALE_EVIDENCE' then raise; end if;
    end;
  end loop;
  perform public.save_notice_items(actor,allow_id,gen_random_uuid(),creator,pub,
    jsonb_build_array(verified_jacket||'{"name":"다른 재킷","sourceKind":"ai","creatorConfirmedNote":null}'::jsonb));
  seen:=public.read_notice_items(null,'notice-items','open-post','ko');
  if seen#>>'{items,0,name}' is distinct from '다른 재킷' or seen->'items'->0 ? 'verifiedByCreator' then
    raise exception 'renamed item kept verification: %', seen;
  end if;
  perform public.save_notice_items(actor,allow_id,gen_random_uuid(),creator,pub,
    jsonb_build_array(verified_jacket||'{"sourceKind":"creator","creatorConfirmedNote":"new evidence"}'::jsonb));
  if public.read_notice_items(null,'notice-items','open-post','ko')#>>'{items,0,verifiedByCreator}' is distinct from 'true' then
    raise exception 'new evidence was ignored';
  end if;

  -- A members-only post: the same gate as the post. A stranger gets nothing, not even an empty list.
  perform public.save_notice_items(actor,allow_id,gen_random_uuid(),creator,mem,jsonb_build_array(jacket||'{"isPublic":true,"creatorConfirmed":true}'::jsonb));
  if public.read_notice_items(null,'notice-items','members-post','ko') is not null then raise exception 'a members-only post leaked its items'; end if;
  if public.read_notice_items(null,'notice-items','no-such-post','ko') is not null then raise exception 'an unknown post answered'; end if;
end $$;
rollback;
