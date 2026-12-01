-- PERF-HOME-RANK-LOGIN-1201: the home stamp ranking read spent 206 of 227 ms (production, top ten, 174 passports)
-- working out each row's highest stage again. The ten minute build already reads every stamped passport's stage rank,
-- so it now stores each fan's stage key and the read uses it. A row without a stored key (a snapshot built before this
-- migration, or policy 3 and older) keeps the live answer. No stage rule changes.
-- The stored key is as old as the snapshot, like the tier, score and rank beside it.
begin;
set local lock_timeout = '5s';

alter table public.home_ranking_daily add column stage_key text;

do $patch$
declare p record; d text;
begin
  for p in select * from (values
    -- The passports fan_highest_stage_key reads: every passport (its status is always 'issued') of a counted creator. Stamped ones
    -- reuse the rank read above;
    -- one without a counted stamp (none among ranked fans on production, 2026-12-01) asks the rule once. Of those whose
    -- tier is the fan's tier, the highest stage. Worked out for every fan in one pass.
    ('public.build_home_stamp_rankings(date,timestamptz)',
     $o$       group by r.app_user_id
    ), most as ($o$,
     $n$       group by r.app_user_id
    ), held as (
      select r.app_user_id, r.stage_rank from ranked r
      union all
      select u.app_user_id, public.passport_stamp_stage_rank(u.app_user_id, u.celebrity_id)
        from (select fp.app_user_id, fp.celebrity_id
                from public.fan_passports fp
                join public.reward_policy_activation pa on pa.singleton and pa.policy_version >= 4
                join pg_temp.home_counted_creators k on k.celebrity_id = fp.celebrity_id
                join fans f on f.app_user_id = fp.app_user_id
               where not exists (select 1 from ranked r where r.app_user_id = fp.app_user_id and r.celebrity_id = fp.celebrity_id)
              offset 0) u
    ), highest as (
      select h.app_user_id, public.fan_level_rank(s.tier_name) as tier_rank,
             (pg_catalog.array_agg(s.stage_key order by s.stage_rank desc))[1] as stage_key
        from held h
        join public.reward_policy_tier_stages s on s.policy_version = 4 and s.stage_rank = h.stage_rank
       group by h.app_user_id, public.fan_level_rank(s.tier_name)
    ), most as ($n$),
    ('public.build_home_stamp_rankings(date,timestamptz)',
     $o$           case when ch.app_user_id is not null then ch.celebrity_id else m.celebrity_id end as favorite
$o$,
     $n$           case when ch.app_user_id is not null then ch.celebrity_id else m.celebrity_id end as favorite,
           hi.stage_key
$n$),
    ('public.build_home_stamp_rankings(date,timestamptz)',
     $o$      left join pg_temp.home_chosen ch on ch.app_user_id = f.app_user_id;
$o$,
     $n$      left join pg_temp.home_chosen ch on ch.app_user_id = f.app_user_id
      left join highest hi on hi.app_user_id = f.app_user_id and hi.tier_rank = f.tier_rank;
$n$),
    ('public.build_home_stamp_rankings(date,timestamptz)',
     $o$computed_at, jjinfan_count)$o$,
     $n$computed_at, jjinfan_count, stage_key)$n$),
    ('public.build_home_stamp_rankings(date,timestamptz)',
     $o$x.last_at, p_now, x.jjinfan_count$o$,
     $n$x.last_at, p_now, x.jjinfan_count, x.stage_key$n$),
    ('public.build_home_stamp_rankings(date,timestamptz)',
     $o$select s.app_user_id, s.total, s.last_at, s.tier, s.favorite,$o$,
     $n$select s.app_user_id, s.total, s.last_at, s.tier, s.favorite, s.stage_key,$n$),
    ('public.read_home_fan_ranking_stamps(uuid,text,integer)',
     $o$a.rank as ref_rank,$o$,
     $n$a.rank as ref_rank, t.stage_key,$n$),
    -- A row without a tier has no stage either way (fan_highest_stage_key matches the tier's name), so it is not asked.
    ('public.read_home_fan_ranking_stamps(uuid,text,integer)',
     $o$'stage', public.fan_highest_stage_key(v.subject_id, v.tier),$o$,
     $n$'stage', coalesce(v.stage_key, case when v.tier is not null then public.fan_highest_stage_key(v.subject_id, v.tier) end),$n$)
  ) v(fn, old_text, new_text) loop
    d := pg_get_functiondef(p.fn::regprocedure);
    if (length(d) - length(replace(d, p.old_text, ''))) / length(p.old_text) <> 1 then
      raise exception 'STORED_STAGE_ANCHOR: % does not hold "%" exactly once', p.fn, p.old_text;
    end if;
    execute replace(d, p.old_text, p.new_text);
  end loop;
end
$patch$;

notify pgrst, 'reload schema';
commit;
