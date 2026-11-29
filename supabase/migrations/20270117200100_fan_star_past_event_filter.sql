-- STAR-ALWAYS-1129: the public count of past like events leaves out stars that were filled in later.
-- A separate file because production did not yet have read_public_past_event_stats (20270116160200) when
-- 20270117200000 went there. When that function reaches a database, this file has to travel with it.
begin;
set local lock_timeout = '5s';

do $$
declare patch record; def text:=pg_catalog.pg_get_functiondef('public.read_public_past_event_stats()'::regprocedure);
begin
  if position('backfilled_at' in def)>0 then return; end if;
  for patch in select * from (values
    ($a$where c.slug='x-opening-1116'),$a$, $b$where c.slug='x-opening-1116' and r.backfilled_at is null),$b$),
    ($a$where r.completed_at>=w.starts_at and $a$, $b$where r.backfilled_at is null and r.completed_at>=w.starts_at and $b$)
  ) as p(anchor,replacement) loop
    if position(patch.anchor in def)=0 then raise exception 'FAN_STAR_PAST_EVENT_ANCHOR_MISSING'; end if;
    def:=replace(def,patch.anchor,patch.replacement);
  end loop;
  execute def;
end $$;

notify pgrst, 'reload schema';
commit;
