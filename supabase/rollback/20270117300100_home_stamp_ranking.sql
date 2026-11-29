-- Undo 20270117300100 (roll the web back first: the home board asks for metric=stamps).
begin;
set local lock_timeout = '5s';
do $$
declare p record; d text;
begin
  for p in select * from (values
    ('public.build_home_metric_rankings(date,timestamptz)',
     $o$  return counts || public.build_home_stamp_rankings(p_day, p_now);
end$o$,
     $n$  return counts;
end$n$),
    ('public.home_ranking_profile_subject(uuid,jsonb)',
     $o$not in ('hearts','points','stamps') then return null; end if;
  if p_ref->>'metric' = 'stamps' then return public.home_ranking_stamps_subject(p_viewer, p_ref); end if;$o$,
     $n$not in ('hearts','points') then return null; end if;$n$)
  ) v(fn, old_text, new_text) loop
    d := pg_get_functiondef(p.fn::regprocedure);
    if position(p.old_text in d) = 0 then raise exception 'STAMP_RANKING_ROLLBACK: % is not in the applied shape', p.fn; end if;
    execute replace(d, p.old_text, p.new_text);
  end loop;
end $$;
drop function public.read_home_fan_ranking_stamps(uuid, text, integer), public.home_ranking_stamps_subject(uuid, jsonb), public.build_home_stamp_rankings(date, timestamptz);
delete from public.home_ranking_daily where kind like 'fan\_stamp\_%';
delete from public.home_ranking_kind_builds where kind like 'fan\_stamp\_%';
alter table public.home_ranking_daily drop constraint home_ranking_daily_kind_check,
  add constraint home_ranking_daily_kind_check check (kind in ('fan_hearts','fan_points','creator_jjinfan','creator_hearts','fan_point_all','fan_point_day','fan_point_week','creator_like_all','creator_like_day','creator_like_week'));
alter table public.home_ranking_kind_builds drop constraint home_ranking_kind_builds_kind_check,
  add constraint home_ranking_kind_builds_kind_check check (kind in ('fan_hearts','fan_points','creator_jjinfan','creator_hearts','fan_point_all','fan_point_day','fan_point_week','creator_like_all','creator_like_day','creator_like_week'));
notify pgrst, 'reload schema';
commit;
