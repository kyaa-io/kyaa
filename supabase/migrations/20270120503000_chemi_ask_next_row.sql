-- 케미 질문하기 답 끝의 활동 행(A2UI-CHEMI-ASK-ACTION-ROWS-P1-1227, DEV 시험)을 결과 목록과 같은 측정(chemi_result_next)으로 센다.
-- 새 행 이름 'ask': view 는 {step:'view', from, row:'ask'}, open·arrive 는 row 'ask' 를 더 받는다. 다른 규칙은 그대로다.
-- record_product_event_v1 은 적용 때의 정의 위에 고쳐 써서 앞선 고침(20270117300000·20270117700000·20270117910000)이 남는다.
-- ORDER: 웹보다 먼저. 옛 웹은 이 행을 보내지 않으므로 그대로 동작한다.
begin;
set local lock_timeout = '5s';

do $patch$
declare
  old_body text := pg_get_functiondef('public.record_product_event_v1(smallint,text,uuid,text,uuid,uuid,uuid,uuid,text,text,timestamptz,jsonb)'::regprocedure);
  body text;
begin
  body := replace(old_body,
    $old$    or (p_properties->>'step' = 'view' and p_properties - array['step','from']::text[] <> '{}'::jsonb)$old$,
    $new$    or (p_properties->>'step' = 'view' and (p_properties - array['step','from','row']::text[] <> '{}'::jsonb
      or coalesce(p_properties->>'row','ask') <> 'ask'))$new$);
  body := replace(body,
    $old$      or coalesce(p_properties->>'row','') not in ('creator','content')$old$,
    $new$      or coalesce(p_properties->>'row','') not in ('creator','content','ask')$new$);
  if position($new$coalesce(p_properties->>'row','ask') <> 'ask'$new$ in body) = 0
    or position($new$not in ('creator','content','ask')$new$ in body) = 0 then
    raise exception 'Missing chemi_result_next rule';
  end if;
  execute body;
end $patch$;
commit;
