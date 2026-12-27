begin;
-- 질문하기 대체 답(p_free): AI 가 끝내 답하지 못한 질문은 무료 수·이용권·포인트를 쓰지 않고, 이어 묻기는 된다.
do $$
declare u uuid := gen_random_uuid(); r uuid; k uuid := gen_random_uuid(); h text := repeat('c', 64); out jsonb; state jsonb;
  lot uuid;
begin
  insert into public.app_users(id, privy_user_id, verified_email) values (u, 'did:privy:ask-free', 'ask-free@example.test');
  insert into public.chemi_readings(user_id, content, kind, character, target_key, kst_date, result, engine_version, table_version)
    values (u, 'tarot', 'daily', 'yuna', '', public.dukjil_kst_date(), '{"cards":[{"card":3,"reversed":false}]}', 't', 't') returning id into r;
  -- 무료가 남았을 때 대체 답은 무료 수를 줄이지 않는다.
  out := public.chemi_ask_submit(u, k, 'yuna', 'tarot', r, 'love', 'f1', h, null, 'fallback', false, true);
  if out->>'charged' <> 'false' or out->>'paid' <> 'false' or out#>>'{state,freeLeft}' <> '3' or out#>>'{thread,status}' <> 'answered'
    then raise exception 'free with free left %', out; end if;
  if not (select free from public.chemi_ask_threads where id = k) then raise exception 'free mark missing'; end if;
  -- 같은 번호 재전송은 처음 결과 그대로.
  out := public.chemi_ask_submit(u, k, 'yuna', 'tarot', r, 'love', 'f1', h, null, 'fallback', false, true);
  if out->>'replayed' <> 'true' or out#>>'{state,freeLeft}' <> '3' then raise exception 'free replay %', out; end if;
  -- 이어 묻기는 지금처럼 된다.
  out := public.chemi_ask_followup(u, k, 'f1 more', 'more');
  if (select followup_status from public.chemi_ask_threads where id = k) <> 'answered' then raise exception 'followup %', out; end if;
  -- p_free 없이(기본값 false) 부르면 지금과 같이 무료 수가 준다.
  out := public.chemi_ask_submit(u, gen_random_uuid(), 'yuna', 'tarot', r, 'love', 'q1', h, null, 'a');
  if out->>'charged' <> 'true' or out#>>'{state,freeLeft}' <> '2' then raise exception 'default charge %', out; end if;
  perform public.chemi_ask_submit(u, gen_random_uuid(), 'yuna', 'tarot', r, 'love', 'q2', h, null, 'a', false, false);
  perform public.chemi_ask_submit(u, gen_random_uuid(), 'yuna', 'tarot', r, 'love', 'q3', h, null, 'a');
  -- 이용권이 남았을 때 대체 답은 이용권을 쓰지 않는다.
  insert into public.chemi_pass_lots (user_id, pass_kind, bucket, grant_key, qty, remaining)
    values (u, 'ask', 'initial_free', 'ask-free-test:' || u, 1, 1) returning id into lot;
  out := public.chemi_ask_submit(u, gen_random_uuid(), 'yuna', 'tarot', r, 'love', 'f2', h, null, 'fallback', false, true);
  if out->>'charged' <> 'false' or out#>>'{state,passes}' <> '1' or (select remaining from public.chemi_pass_lots where id = lot) <> 1
    or exists (select from public.chemi_pass_ledger where user_id = u) then raise exception 'free pass kept %', out; end if;
  -- 이용권 질문은 지금과 같이 1개 쓴다.
  out := public.chemi_ask_submit(u, gen_random_uuid(), 'yuna', 'tarot', r, 'love', 'q4', h, null, 'a');
  if out#>>'{state,passes}' <> '0' then raise exception 'pass used %', out; end if;
  -- 포인트 질문 차례의 대체 답은 포인트·추가 수를 쓰지 않는다.
  perform public.group_wallet_post(u, 'fan_point', 30, 'chemi_reward', gen_random_uuid());
  out := public.chemi_ask_submit(u, gen_random_uuid(), 'yuna', 'tarot', r, 'love', 'f3', h, null, 'fallback', true, true);
  if out->>'paid' <> 'false' or out#>>'{state,points}' <> '30' or out#>>'{state,extraLeft}' <> '3'
    or exists (select from public.mobile_fan_economy_ledger where app_user_id = u and source_type = 'chemi_ask_extra')
    then raise exception 'free points kept %', out; end if;
  out := public.chemi_ask_submit(u, gen_random_uuid(), 'yuna', 'tarot', r, 'love', 'q5', h, null, 'a', true);
  if out->>'paid' <> 'true' or out#>>'{state,points}' <> '10' or out#>>'{state,extraLeft}' <> '2' then raise exception 'paid %', out; end if;
  -- 남은 질문이 없으면 대체 답도 한도로 거절된다(무한 무료 답 막기).
  begin
    perform public.chemi_ask_submit(u, gen_random_uuid(), 'yuna', 'tarot', r, 'love', 'f4', h, null, 'fallback', false, true);
    raise exception 'free over limit';
  exception when raise_exception then if sqlerrm <> 'CHEMI_LIMIT' then raise; end if; end;
  state := public.chemi_ask_state(u, null, null);
  if jsonb_array_length(state->'threads') <> 8 then raise exception 'threads %', state->'threads'; end if;
  raise notice 'ASK_FREE_FALLBACK_OK';
end $$;
rollback;
