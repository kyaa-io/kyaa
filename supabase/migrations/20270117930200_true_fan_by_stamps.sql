-- DOC-1pam0-STAMP-TIER-ON: the 찐팬 tab of the fan list, the 찐팬 head counts of the home ranking and the 찐팬 gauge follow the
-- one true fan rule of 20270117930000 (jjinfan_pairs: nine mission book stamp kinds, or hearts held before the claim was
-- retired). Until now the list and the home counts read hearts only, which nobody can earn since 20270116030007, so a fan who
-- filled the nine slots was left out; the gauge counted the nine kinds only, so an old heart holder was left out of it.
-- These changes do not wait for the tier pointer.
-- Heart amounts, their order and every answer's keys stay as they were. The next daily build fills the stored home rows
-- (a read rebuilds a day older than ten minutes).
-- Rollback: supabase/rollback/20270117930200_true_fan_by_stamps.sql.
begin;
set local lock_timeout = '5s';

-- first_jjinfan_at is null exactly for a fan who is not a true fan; the list filter and the "찐팬 <date>" line read it.
create or replace function public.group_fan_sort_stats(p_user uuid,p_creator uuid,p_joined timestamptz)
returns table(hearts bigint,stamps bigint,first_jjinfan_at timestamptz,last_active_at timestamptz)
language sql stable set search_path='' as $$
 select coalesce(h.hearts,0),s.n,
  public.jjinfan_since(p_user,p_creator),
  greatest(p_joined,h.achieved_at,s.last_at,
   (select max(a.occurred_at) from public.fan_activities a where a.app_user_id=p_user and a.celebrity_id=p_creator))
 from (select count(*) n,max(issued_at) last_at from public.community_stamps where app_user_id=p_user and celebrity_id=p_creator and revoked_at is null)s
 left join public.heart_totals()h on h.app_user_id=p_user and h.celebrity_id=p_creator
$$;

-- The gauges and challenge pages count the same people (20270116030007 counted the nine kinds only).
create or replace function public.creator_jjinfan_count(p_celebrity uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select count(*) from public.jjinfan_pairs() j where j.celebrity_id = p_celebrity
$$;

do $patch$
declare p record; d text; owner_name name; anchor text;
begin
  select pg_catalog.pg_get_userbyid(proowner) into owner_name from pg_catalog.pg_proc where oid = 'public.creator_jjinfan_count(uuid)'::regprocedure;
  if owner_name <> current_user then execute format('grant execute on function public.jjinfan_pairs() to %I', owner_name); end if;

  for p in select * from (values
    ('public.read_group_fans(uuid,uuid,text,text,jsonb,integer,public.content_locale,boolean)',
     $o$and(p_mode<>'jjinfans' or stats.hearts>0)$o$,
     $n$and(p_mode<>'jjinfans' or stats.first_jjinfan_at is not null)$n$),
    -- One copy of the true fans per build, beside the copy of the hearts.
    ('public.refresh_home_rankings(timestamp with time zone)',
     $o$    from public.heart_totals() t;
$o$,
     $n$    from public.heart_totals() t;
  drop table if exists pg_temp.home_true_fans;
  create temporary table home_true_fans on commit drop as
    select j.app_user_id, j.celebrity_id, j.since_at,
           exists (select 1 from pg_temp.home_counted_creators k where k.celebrity_id = j.celebrity_id) as counted
      from public.jjinfan_pairs() j;
  create index on pg_temp.home_true_fans (app_user_id);
$n$),
    -- Per fan: the number of counted creators the fan is a true fan of, also for a fan with neither hearts nor mileage.
    ('public.refresh_home_rankings(timestamp with time zone)',
     $o$select t.app_user_id, sum(t.hearts)::bigint as hearts, count(*)::bigint as jjinfan_count,$o$,
     $n$select t.app_user_id, sum(t.hearts)::bigint as hearts,$n$),
    ('public.refresh_home_rankings(timestamp with time zone)',
     $o$coalesce(hd.jjinfan_count, 0)::bigint as jjinfan_count, hd.tier,$o$,
     $n$(select count(*) from pg_temp.home_true_fans f where f.app_user_id = s.app_user_id and f.counted)::bigint as jjinfan_count, hd.tier,$n$),
    ('public.refresh_home_rankings(timestamp with time zone)',
     $o$from (select h.app_user_id from held h union select p.app_user_id from pg_temp.home_points p) s$o$,
     $n$from (select h.app_user_id from held h union select p.app_user_id from pg_temp.home_points p
            union select f.app_user_id from pg_temp.home_true_fans f where f.counted) s$n$),
    -- The creator list by 찐팬. Every holder of hearts is a true fan, so no heart amount is lost by starting from the true fans.
    ('public.refresh_home_rankings(timestamp with time zone)',
     $o$from (select t.celebrity_id, count(*) as fans, sum(t.hearts) as hearts, max(t.achieved_at) as achieved_at
                    from pg_temp.home_heart_totals t
                   where t.counted
                   group by t.celebrity_id) x$o$,
     $n$from (select f.celebrity_id, count(*) as fans, coalesce(sum(t.hearts), 0)::bigint as hearts, max(f.since_at) as achieved_at
                    from pg_temp.home_true_fans f
                    left join pg_temp.home_heart_totals t on t.app_user_id = f.app_user_id and t.celebrity_id = f.celebrity_id
                   where f.counted
                   group by f.celebrity_id) x$n$),
    ('public.build_home_metric_rankings(date,timestamp with time zone)',
     $o$select t.celebrity_id, sum(t.hearts)::bigint as hearts, count(*)::bigint as fans from pg_temp.home_heart_totals t where t.counted group by t.celebrity_id;$o$,
     $n$select f.celebrity_id, coalesce(sum(t.hearts), 0)::bigint as hearts, count(*)::bigint as fans
      from pg_temp.home_true_fans f
      left join pg_temp.home_heart_totals t on t.app_user_id = f.app_user_id and t.celebrity_id = f.celebrity_id
     where f.counted group by f.celebrity_id;$n$)
  ) v(fn, old_text, new_text) loop
    select pg_catalog.pg_get_userbyid(proowner) into owner_name from pg_catalog.pg_proc where oid = p.fn::regprocedure;
    if owner_name in ('anon', 'authenticated', 'service_role') or not pg_catalog.pg_has_role(current_user, owner_name, 'USAGE') then
      raise exception 'TRUE_FAN_OWNER_GAP: % cannot replace % owned by %', current_user, p.fn, owner_name;
    end if;
    d := pg_catalog.pg_get_functiondef(p.fn::regprocedure);
    if (length(d) - length(replace(d, p.old_text, ''))) / length(p.old_text) <> 1 then
      raise exception 'TRUE_FAN_ANCHOR: % does not hold "%" exactly once', p.fn, p.old_text;
    end if;
    execute replace(d, p.old_text, p.new_text);
    if owner_name <> current_user then execute format('grant execute on function public.jjinfan_pairs(), public.jjinfan_since(uuid,uuid) to %I', owner_name); end if;
  end loop;

  -- group_fan_sort_stats runs with the rights of the directory readers: register the new function with their owners.
  d := pg_catalog.pg_get_functiondef('public.group_public_directory_owner_functions()'::regprocedure);
  anchor := 'ARRAY[';
  if position(anchor in d) = 0 then anchor := 'array['; end if;
  if position(anchor in d) = 0 then raise exception 'TRUE_FAN_SHAPE: owner functions'; end if;
  execute replace(d, anchor, anchor || '''public.jjinfan_since(uuid,uuid)'',');
end
$patch$;

select public.group_public_directory_owner_access();
select public.group_public_directory_owner_check();
notify pgrst, 'reload schema';
commit;
