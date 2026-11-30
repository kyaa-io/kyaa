-- Undo 20270117930200. The tier calculation (20270117930000) is turned off by moving the pointer back to 3, which this file
-- does not do.
begin;
set local lock_timeout = '5s';

create or replace function public.group_fan_sort_stats(p_user uuid,p_creator uuid,p_joined timestamptz)
returns table(hearts bigint,stamps bigint,first_jjinfan_at timestamptz,last_active_at timestamptz)
language sql stable set search_path='' as $$
 select coalesce(h.hearts,0),s.n,
  case when coalesce(h.hearts,0)>0 then least(
   (select min(l.created_at) from public.creator_heart_ledger l where l.app_user_id=p_user and l.celebrity_id=p_creator and l.source_type='passport_page_claim'),
   (select min(c.converted_at) from public.fan_heart_conversions c where c.app_user_id=p_user and c.celebrity_id=p_creator and c.hearts>0)) end,
  greatest(p_joined,h.achieved_at,s.last_at,
   (select max(a.occurred_at) from public.fan_activities a where a.app_user_id=p_user and a.celebrity_id=p_creator))
 from (select count(*) n,max(issued_at) last_at from public.community_stamps where app_user_id=p_user and celebrity_id=p_creator and revoked_at is null)s
 left join public.heart_totals()h on h.app_user_id=p_user and h.celebrity_id=p_creator
$$;

create or replace function public.creator_jjinfan_count(p_celebrity uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select count(*) from (
    select p.app_user_id
    from public.fan_passports p
    join public.app_users u on u.id = p.app_user_id and u.status = 'active'
    join public.passport_page_slots slot on slot.passport_id = p.id and slot.page_no = 1
    join public.community_stamps s on s.id = slot.stamp_id and s.revoked_at is null
    where p.celebrity_id = p_celebrity and p.business_status = 'issued'
    group by p.id, p.app_user_id
    having count(distinct s.kind) = 9
  ) completed
$$;

do $undo$
declare p record; d text;
begin
  for p in select * from (values
    ('public.read_group_fans(uuid,uuid,text,text,jsonb,integer,public.content_locale,boolean)',
     $o$and(p_mode<>'jjinfans' or stats.first_jjinfan_at is not null)$o$,
     $n$and(p_mode<>'jjinfans' or stats.hearts>0)$n$),
    ('public.refresh_home_rankings(timestamp with time zone)',
     $o$
  drop table if exists pg_temp.home_true_fans;
  create temporary table home_true_fans on commit drop as
    select j.app_user_id, j.celebrity_id, j.since_at,
           exists (select 1 from pg_temp.home_counted_creators k where k.celebrity_id = j.celebrity_id) as counted
      from public.jjinfan_pairs() j;
  create index on pg_temp.home_true_fans (app_user_id);$o$,
     $n$$n$),
    ('public.refresh_home_rankings(timestamp with time zone)',
     $o$select t.app_user_id, sum(t.hearts)::bigint as hearts,
$o$,
     $n$select t.app_user_id, sum(t.hearts)::bigint as hearts, count(*)::bigint as jjinfan_count,
$n$),
    ('public.refresh_home_rankings(timestamp with time zone)',
     $o$(select count(*) from pg_temp.home_true_fans f where f.app_user_id = s.app_user_id and f.counted)::bigint as jjinfan_count, hd.tier,$o$,
     $n$coalesce(hd.jjinfan_count, 0)::bigint as jjinfan_count, hd.tier,$n$),
    ('public.refresh_home_rankings(timestamp with time zone)',
     $o$from (select h.app_user_id from held h union select p.app_user_id from pg_temp.home_points p
            union select f.app_user_id from pg_temp.home_true_fans f where f.counted) s$o$,
     $n$from (select h.app_user_id from held h union select p.app_user_id from pg_temp.home_points p) s$n$),
    ('public.refresh_home_rankings(timestamp with time zone)',
     $o$from (select f.celebrity_id, count(*) as fans, coalesce(sum(t.hearts), 0)::bigint as hearts, max(f.since_at) as achieved_at
                    from pg_temp.home_true_fans f
                    left join pg_temp.home_heart_totals t on t.app_user_id = f.app_user_id and t.celebrity_id = f.celebrity_id
                   where f.counted
                   group by f.celebrity_id) x$o$,
     $n$from (select t.celebrity_id, count(*) as fans, sum(t.hearts) as hearts, max(t.achieved_at) as achieved_at
                    from pg_temp.home_heart_totals t
                   where t.counted
                   group by t.celebrity_id) x$n$),
    ('public.build_home_metric_rankings(date,timestamp with time zone)',
     $o$select f.celebrity_id, coalesce(sum(t.hearts), 0)::bigint as hearts, count(*)::bigint as fans
      from pg_temp.home_true_fans f
      left join pg_temp.home_heart_totals t on t.app_user_id = f.app_user_id and t.celebrity_id = f.celebrity_id
     where f.counted group by f.celebrity_id;$o$,
     $n$select t.celebrity_id, sum(t.hearts)::bigint as hearts, count(*)::bigint as fans from pg_temp.home_heart_totals t where t.counted group by t.celebrity_id;$n$),
    ('public.group_public_directory_owner_functions()',
     $o$'public.jjinfan_since(uuid,uuid)',$o$, $n$$n$)
  ) v(fn, old_text, new_text) loop
    d := pg_get_functiondef(p.fn::regprocedure);
    if position(p.old_text in d) = 0 then raise exception 'TRUE_FAN_ROLLBACK: % does not hold the applied shape "%"', p.fn, p.old_text; end if;
    execute replace(d, p.old_text, p.new_text);
  end loop;
end $undo$;
notify pgrst, 'reload schema';
commit;
