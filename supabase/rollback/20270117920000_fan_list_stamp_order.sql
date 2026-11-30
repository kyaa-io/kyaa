-- 팬 목록을 하트 우선 정렬로 되돌린다. 웹은 어느 순서든 읽는다(목록 제목만 순서와 맞지 않게 된다).
begin;
set local lock_timeout = '5s';
do $rollback$
declare
  fans constant text := 'public.read_group_fans(uuid,uuid,text,text,jsonb,integer,public.content_locale,boolean)';
  def text; item record;
begin
  def := pg_catalog.pg_get_functiondef(fans::regprocedure);
  for item in select * from (values
    ('(-stamps,', '(-hearts,-stamps,', 1),
    ($a$(-(p_cursor->>'stamps')::bigint,$a$, $a$(-(p_cursor->>'hearts')::bigint,-(p_cursor->>'stamps')::bigint,$a$, 1),
    ('order by stamps desc,', 'order by hearts desc,stamps desc,', 2),
    ('order by x.stamps desc,', 'order by x.hearts desc,x.stamps desc,', 1),
    ('from shown order by stamps,', 'from shown order by hearts,stamps,', 1)
  ) as patch(anchor, replacement, expected) loop
    if (length(def) - length(replace(def, item.anchor, ''))) / length(item.anchor) <> item.expected then
      raise exception 'FAN_LIST_STAMP_ORDER_SHAPE: rollback %', item.anchor;
    end if;
    def := replace(def, item.anchor, item.replacement);
  end loop;
  execute def;
end $rollback$;
notify pgrst, 'reload schema';
commit;
