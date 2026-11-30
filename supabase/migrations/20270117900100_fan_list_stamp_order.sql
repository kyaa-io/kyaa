begin;
set local lock_timeout = '5s';

-- 하트 개념 삭제(사용자 2026-11-30). 팬·랭킹 탭의 팬 목록은 누적 스탬프가 많은 순으로 보인다(같으면 최근 활동, 그다음 회원 ID).
-- read_group_fans 의 정렬·커서 비교만 바꾼다. 돌려주는 값, 찐팬 칸의 거름(p_mode='jjinfans'), 커서의 키 네 개는 그대로라
-- 배포된 웹이 그대로 읽는다. 이 적용 전에 받은 커서는 그 위치의 스탬프·활동 시각으로 이어진다.
-- Rollback: supabase/rollback/20270117900100_fan_list_stamp_order.sql.
do $patch$
declare
  fans constant text := 'public.read_group_fans(uuid,uuid,text,text,jsonb,integer,public.content_locale,boolean)';
  def text; item record; owner_name name;
begin
  select pg_catalog.pg_get_userbyid(proowner) into owner_name from pg_catalog.pg_proc where oid = fans::regprocedure;
  if owner_name in ('anon', 'authenticated', 'service_role') or not pg_catalog.pg_has_role(current_user, owner_name, 'USAGE') then
    raise exception 'FAN_LIST_STAMP_ORDER_OWNER_GAP: % cannot replace % owned by %', current_user, fans, owner_name;
  end if;
  def := pg_catalog.pg_get_functiondef(fans::regprocedure);
  for item in select * from (values
    ('(-hearts,-stamps,', '(-stamps,', 1),
    ($a$(-(p_cursor->>'hearts')::bigint,-(p_cursor->>'stamps')::bigint,$a$, $a$(-(p_cursor->>'stamps')::bigint,$a$, 1),
    ('order by hearts desc,stamps desc,', 'order by stamps desc,', 2),
    ('order by x.hearts desc,x.stamps desc,', 'order by x.stamps desc,', 1),
    ('from shown order by hearts,stamps,', 'from shown order by stamps,', 1)
  ) as patch(anchor, replacement, expected) loop
    if (length(def) - length(replace(def, item.anchor, ''))) / length(item.anchor) <> item.expected then
      raise exception 'FAN_LIST_STAMP_ORDER_SHAPE: %', item.anchor;
    end if;
    def := replace(def, item.anchor, item.replacement);
  end loop;
  execute def;
end $patch$;

notify pgrst, 'reload schema';
commit;
