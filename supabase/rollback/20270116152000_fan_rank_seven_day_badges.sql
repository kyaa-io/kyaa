-- Rollback of 20270116152000_fan_rank_seven_day_badges.sql: the dukjil week board goes back to the stamp count the global refresh builds.
-- ORDER: roll the web back first (it calls read_page_fan_rank), then THIS file. Settled badges are deleted with their tables; applying the migration again settles only the last week and month.
begin;
set local lock_timeout = '5s';

do $patch$
declare def text; anchor text;
begin
  def := pg_catalog.pg_get_functiondef('public.refresh_ranking_snapshots(timestamptz)'::regprocedure);
  anchor := $a$continue when k = 'dukjil' and per in ('all', 'week');$a$;
  if position(anchor in def) = 0 then raise exception 'FAN_RANK_ROLLBACK_UNPATCHED: refresh_ranking_snapshots'; end if;
  execute replace(def, anchor, $a$continue when k = 'dukjil' and per = 'all';$a$);
end $patch$;

drop function public.read_page_fan_rank(uuid, uuid, timestamptz);
drop function public.refresh_fan_rank_snapshot(uuid, timestamptz, boolean);
drop function public.settle_fan_rank_badges(uuid, timestamptz);
drop table public.fan_rank_settlements;
drop table public.fan_rank_badges;
drop function public.fan_rank_scores(uuid, timestamptz, timestamptz);
drop function public.fan_rank_window(timestamptz);
drop function public.fan_rank_branch(text);
-- Snapshots written by refresh_fan_rank_snapshot are replaced by the next global refresh.
delete from public.ranking_snapshots where kind = 'dukjil' and period = 'week';
commit;
