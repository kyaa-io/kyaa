-- DOC-1pam0-STAMP-TIER-ON. 20270116030006 published the policy 4 schedule, but every tier function still read hearts for
-- "policy >= 3", so moving the pointer to 4 would have kept the heart tiers. This file adds the stamp calculation behind
-- "policy >= 4". Nothing here moves the pointer: while it is 3 every answer is the same as before. The true fan rule
-- (jjinfan_pairs) is defined here for the Gold gate; 20270117930200 moves the lists and counts to it.
--
-- Policy 4 (user decision 11/25): tier per creator by cumulative stamps = filled passport slots on every page.
-- From Gold the fan must be a true fan (jjinfan_pairs below); without it the stage stops at Silver 2.
-- A stage held when the pointer first moves to 4 is kept (floor), as is the stage a proof reward granted.
begin;
set local lock_timeout = '5s';

create table public.fan_tier_stage_floors (
  app_user_id uuid not null references public.app_users(id) on delete cascade,
  celebrity_id uuid not null references public.celebrities(id) on delete cascade,
  stage_rank smallint not null check (stage_rank between 2 and 11),
  source_policy_version integer not null,
  captured_at timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (app_user_id, celebrity_id)
);
do $$ declare owner_role record; begin
  select rolname, rolsuper, rolbypassrls into owner_role from pg_roles where rolname = current_user;
  alter table public.fan_tier_stage_floors enable row level security;
  alter table public.fan_tier_stage_floors force row level security;
  revoke all on public.fan_tier_stage_floors from public, anon, authenticated, service_role;
  if not owner_role.rolsuper and not owner_role.rolbypassrls then
    execute format('create policy fan_tier_stage_floors_owner on public.fan_tier_stage_floors for all to %I using (true) with check (true)', owner_role.rolname);
  end if;
end $$;

-- The one true fan rule (user decision 11/30: by the mission book stamps, and nobody who is a true fan stops being one):
-- all nine stamp kinds on the first page of an issued passport, or hearts held from before the heart claim was retired.
-- since_at is when the earlier of the two was first met. Not security definer and no SET clause on purpose: PostgreSQL then
-- inlines it, so a filter on the fan or the creator reaches the indexes. Only definer functions call it.
create function public.jjinfan_pairs()
returns table(app_user_id uuid, celebrity_id uuid, since_at timestamptz)
language sql stable as $$
  select x.app_user_id, x.celebrity_id, min(x.since_at)
    from (
      select k.app_user_id, k.celebrity_id, max(k.first_at) as since_at
        from (select p.app_user_id, p.celebrity_id, s.kind, min(s.issued_at) as first_at
                from public.fan_passports p
                join public.passport_page_slots slot on slot.passport_id = p.id and slot.page_no = 1
                join public.community_stamps s on s.id = slot.stamp_id and s.revoked_at is null
               where p.business_status = 'issued'
               group by p.app_user_id, p.celebrity_id, s.kind) k
       group by k.app_user_id, k.celebrity_id
      having count(*) = 9
      union all
      select h.app_user_id, h.celebrity_id, min(h.at)
        from (select l.app_user_id, l.celebrity_id, l.amount::bigint as n, l.created_at as at
                from public.creator_heart_ledger l where l.source_type = 'passport_page_claim'
              union all
              select c.app_user_id, c.celebrity_id, c.hearts::bigint, c.converted_at
                from public.fan_heart_conversions c where c.hearts > 0) h
       group by h.app_user_id, h.celebrity_id
      having sum(h.n) > 0
    ) x
    join public.app_users u on u.id = x.app_user_id and u.status = 'active'
   group by x.app_user_id, x.celebrity_id
$$;

-- When one fan became a true fan of one creator; null for everyone else.
create function public.jjinfan_since(p_user uuid, p_celebrity uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select j.since_at from public.jjinfan_pairs() j where j.app_user_id = p_user and j.celebrity_id = p_celebrity
$$;
revoke all on function public.jjinfan_pairs(), public.jjinfan_since(uuid, uuid) from public, anon, authenticated, service_role;

-- Cumulative stamps of one passport and the distinct kinds on its first page.
create function public.passport_stamp_counts(p_user uuid, p_celebrity uuid, out stamps integer, out first_page_kinds integer)
language sql stable security definer set search_path = '' as $$
  select count(*)::integer, (count(distinct s.kind) filter (where slot.page_no = 1))::integer
    from public.fan_passports p
    join public.passport_page_slots slot on slot.passport_id = p.id
    join public.community_stamps s on s.id = slot.stamp_id and s.revoked_at is null
   where p.app_user_id = p_user and p.celebrity_id = p_celebrity
$$;

create function public.passport_stamp_stage_rank(p_user uuid, p_celebrity uuid) returns smallint
language sql stable security definer set search_path = '' as $$
  with counted as (select * from public.passport_stamp_counts(p_user, p_celebrity)),
  earned as (
    select max(stage.stage_rank) as stage_rank from public.reward_policy_tier_stages stage, counted
     where stage.policy_version = 4 and stage.minimum_score <= counted.stamps
  )
  -- Gold (stage rank 4) and above need the true fan; greatest() skips a missing floor or proof reward.
  select greatest(
      case when earned.stage_rank >= 4 and public.jjinfan_since(p_user, p_celebrity) is null then 3 else earned.stage_rank end,
      (select floor.stage_rank from public.fan_tier_stage_floors floor where floor.app_user_id = p_user and floor.celebrity_id = p_celebrity),
      public.proof_reward_stage(p_user, p_celebrity))::smallint
    from earned, counted
$$;

create function public.passport_stamp_tier(p_user uuid, p_celebrity uuid) returns text
language sql stable security definer set search_path = '' as $$
  select stage.tier_name from public.reward_policy_tier_stages stage
   where stage.policy_version = 4 and stage.stage_rank = public.passport_stamp_stage_rank(p_user, p_celebrity)
$$;

-- Same keys as the policy 3 answer of get_fan_passport_stage.
create function public.passport_stamp_stage(p_user uuid, p_celebrity uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object('policyVersion', 4, 'hearts', public.passport_hearts(p_user, p_celebrity),
      'stageKey', stage.stage_key, 'tier', stage.tier_name, 'subdivision', stage.subdivision, 'silverSlotCount', null)
    from public.reward_policy_tier_stages stage
   where stage.policy_version = 4 and stage.stage_rank = public.passport_stamp_stage_rank(p_user, p_celebrity)
$$;

-- "N more stamps to the next stage". Without the true fan title the next Gold-or-higher stage also needs one stamp for
-- each missing kind, so the number never reads 0 while the stage is still locked.
create function public.passport_stamp_stage_progress(p_user uuid, p_celebrity uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with counted as (select * from public.passport_stamp_counts(p_user, p_celebrity)),
  cur as (
    select * from public.reward_policy_tier_stages
     where policy_version = 4 and stage_rank = public.passport_stamp_stage_rank(p_user, p_celebrity)
  ),
  nxt as (
    select stage.* from public.reward_policy_tier_stages stage, cur where stage.policy_version = 4 and stage.stage_rank = cur.stage_rank + 1
  ),
  step as (
    select case when nxt.stage_key is null then 0
        else greatest(nxt.minimum_score - counted.stamps,
          case when nxt.stage_rank >= 4 and public.jjinfan_since(p_user, p_celebrity) is null then 9 - counted.first_page_kinds else 0 end, 0) end as remaining
      from counted left join nxt on true
  )
  select pg_catalog.jsonb_build_object('policyVersion', 4,
      'current', pg_catalog.jsonb_build_object('key', cur.stage_key, 'tier', cur.tier_name, 'subdivision', cur.subdivision, 'rank', cur.stage_rank, 'minimumScore', cur.minimum_score),
      'next', case when nxt.stage_key is null then null else pg_catalog.jsonb_build_object('key', nxt.stage_key, 'tier', nxt.tier_name, 'subdivision', nxt.subdivision, 'rank', nxt.stage_rank, 'minimumScore', nxt.minimum_score) end,
      'remaining', step.remaining,
      'progressPercent', case when nxt.stage_key is null then 100 else
        greatest(0, least(case when step.remaining > 0 then 99 else 100 end,
          pg_catalog.floor((counted.stamps - cur.minimum_score)::numeric * 100 / (nxt.minimum_score - cur.minimum_score))::integer)) end,
      'unit', 'stamps')
    from cur cross join counted cross join step left join nxt on true
$$;

-- The score the older get_fan_stage_progress(score, tier) readers (mobile) need so that it picks the stamp stage.
create function public.passport_stamp_stage_input(p_user uuid, p_celebrity uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select greatest(cur.minimum_score, least(counted.stamps, coalesce(nxt.minimum_score - 1, counted.stamps)))
    from public.reward_policy_tier_stages cur
    cross join public.passport_stamp_counts(p_user, p_celebrity) counted
    left join public.reward_policy_tier_stages nxt on nxt.policy_version = 4 and nxt.stage_rank = cur.stage_rank + 1
   where cur.policy_version = 4 and cur.stage_rank = public.passport_stamp_stage_rank(p_user, p_celebrity)
$$;

revoke all on function public.passport_stamp_counts(uuid, uuid), public.passport_stamp_stage_rank(uuid, uuid),
  public.passport_stamp_tier(uuid, uuid), public.passport_stamp_stage(uuid, uuid), public.passport_stamp_stage_progress(uuid, uuid),
  public.passport_stamp_stage_input(uuid, uuid) from public, anon, authenticated, service_role;

-- Add the policy 4 branch in front of the installed policy 3 branches. Each anchor must be there exactly once.
do $patch$
declare p record; d text;
begin
  for p in select * from (values
    ('public.get_fan_effective_tier(uuid,uuid)',
     $o$select case when activation.policy_version >= 3$o$,
     $n$select case when activation.policy_version >= 4 then public.passport_stamp_tier(p_app_user_id, p_celebrity_id)
    when activation.policy_version >= 3$n$),
    ('public.get_fan_effective_tier_for_score(uuid,uuid,integer,integer)',
     $o$select case when p_policy_version >= 3 then$o$,
     $n$select case when p_policy_version >= 4 then public.passport_stamp_tier(p_app_user_id, p_celebrity_id)
    when p_policy_version >= 3 then$n$),
    ('public.get_fan_score_and_effective_tier(uuid,uuid)',
     $o$'effectiveTier', case when active_policy.policy_version >= 3$o$,
     $n$'effectiveTier', case when active_policy.policy_version >= 4 then public.passport_stamp_tier(p_app_user_id, p_celebrity_id)
      when active_policy.policy_version >= 3$n$),
    ('public.get_fan_passport_stage(uuid,uuid)',
     $o$h := public.passport_hearts(p_user, p_celebrity);$o$,
     $n$if pol >= 4 then return public.passport_stamp_stage(p_user, p_celebrity); end if;
  h := public.passport_hearts(p_user, p_celebrity);$n$),
    ('public.get_fan_passport_stage_progress(uuid,uuid,integer,text)',
     $o$if celebrity is null then return null; end if;$o$,
     $n$if celebrity is null then return null; end if;
  if pol >= 4 then return public.passport_stamp_stage_progress(p_app_user_id, celebrity); end if;$n$),
    ('public.fan_stage_input(uuid,uuid,integer)',
     $o$select case when (select policy_version from public.reward_policy_activation where singleton) >= 3$o$,
     $n$select case when (select policy_version from public.reward_policy_activation where singleton) >= 4
    then coalesce((select public.passport_stamp_stage_input(fp.app_user_id, fp.celebrity_id) from public.fan_passports fp
                   where fp.id = p_passport_id and fp.app_user_id = p_app_user_id), 0)
    when (select policy_version from public.reward_policy_activation where singleton) >= 3$n$),
    ('public.fan_stage_input_creator(uuid,uuid,integer)',
     $o$select case when (select policy_version from public.reward_policy_activation where singleton) >= 3$o$,
     $n$select case when (select policy_version from public.reward_policy_activation where singleton) >= 4
    then public.passport_stamp_stage_input(p_app_user_id, p_celebrity_id)
    when (select policy_version from public.reward_policy_activation where singleton) >= 3$n$),
    ('public.fan_account_stage_input(uuid,integer)',
     $o$select case when (select policy_version from public.reward_policy_activation where singleton) >= 3$o$,
     $n$select case when (select policy_version from public.reward_policy_activation where singleton) >= 4
    then coalesce((select max(public.passport_stamp_stage_input(p.app_user_id, p.celebrity_id)) from public.fan_passports p
                   join public.celebrities c on c.id = p.celebrity_id and c.primary_role <> 'brand'
                   where p.app_user_id = p_app_user_id and p.business_status = 'issued'), 0)
    when (select policy_version from public.reward_policy_activation where singleton) >= 3$n$),
    -- The next tier bonus counted slots to Silver and hearts after it; under policy 4 every step is stamps.
    ('public.read_dukjil_b3_today(uuid,uuid,public.dukjil_policy_versions)',
     $o$  return out;
end$o$,
     $n$  if next_tier is not null and (select a.policy_version from public.reward_policy_activation a where a.singleton) >= 4 then
    select jsonb_set(out, '{nextTierBonus}', (out -> 'nextTierBonus') || jsonb_build_object(
        'progress', least(filled, m.minimum_score - 1), 'target', m.minimum_score)) into out
      from public.reward_policy_tier_milestones m where m.policy_version = 4 and m.tier_name = next_tier;
  end if;
  return out;
end$n$),
    -- Chemi free games per day (match, run, content course) follow the fan's highest tier under policy 4; 3 before it.
    ('public.chemi_issue_play(uuid,uuid,text,text,boolean,integer)',
     $o$slot_kind='free' and status<>'refunded') < 3$o$, $n$slot_kind='free' and status<>'refunded') < public.chemi_free_plays(p_user)$n$),
    ('public.chemi_issue_play(uuid,uuid,text,text,boolean,integer)',
     $o$generate_series(1,3)$o$, $n$generate_series(1,public.chemi_free_plays(p_user))$n$),
    ('public.chemi_course_issue_play(uuid,text,uuid,boolean,integer,jsonb)',
     $o$slot_kind='free' and status<>'refunded') < 3$o$, $n$slot_kind='free' and status<>'refunded') < public.chemi_free_plays(p_user)$n$),
    ('public.chemi_course_issue_play(uuid,text,uuid,boolean,integer,jsonb)',
     $o$generate_series(1,3)$o$, $n$generate_series(1,public.chemi_free_plays(p_user))$n$),
    ('public.chemi_match_lobby(uuid,boolean)',
     $o$'freeRemaining',3-free_used,$o$, $n$'freeRemaining',greatest(public.chemi_free_plays(p_user)-free_used,0),'freeLimit',public.chemi_free_plays(p_user),$n$),
    ('public.chemi_run_lobby(uuid,boolean)',
     $o$'freeRemaining',3-free_used,$o$, $n$'freeRemaining',greatest(public.chemi_free_plays(p_user)-free_used,0),'freeLimit',public.chemi_free_plays(p_user),$n$),
    ('public.chemi_course_lobby(uuid,text,boolean)',
     $o$'freeRemaining',3-free_used,$o$, $n$'freeRemaining',greatest(public.chemi_free_plays(p_user)-free_used,0),'freeLimit',public.chemi_free_plays(p_user),$n$)
  ) v(fn, old_text, new_text) loop
    d := pg_get_functiondef(p.fn::regprocedure);
    if (length(d) - length(replace(d, p.old_text, ''))) / length(p.old_text) <> 1 then
      raise exception 'STAMP_TIER_ANCHOR: % does not hold "%" exactly once', p.fn, p.old_text;
    end if;
    execute replace(d, p.old_text, p.new_text);
  end loop;
end
$patch$;

-- The highest tier over the fan's passports decides the daily limits (the same rule as donation_vote_limit). Lucky draw
-- entries read draw_entries from here.
create function public.fan_daily_limits(p_user uuid)
returns table(tier text, free_games integer, vote_mileage integer, draw_entries integer)
language sql stable security definer set search_path = '' as $$
  with best as (
    select coalesce((select held.tier_name
        from (select public.get_fan_effective_tier(p_user, p.celebrity_id) tier_name
                from public.fan_passports p where p.app_user_id = p_user) held
       where held.tier_name is not null
       order by public.fan_level_rank(held.tier_name) desc limit 1), 'Bronze') as tier_name
  )
  select best.tier_name, limits.free_games, limits.vote_mileage, limits.draw_entries
    from best cross join lateral public.fan_tier_daily_limits(best.tier_name) limits
$$;

create function public.chemi_free_plays(p_user uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select case when (select policy_version from public.reward_policy_activation where singleton) >= 4
    then (select free_games from public.fan_daily_limits(p_user)) else 3 end
$$;

alter table public.chemi_game_plays drop constraint chemi_game_plays_check2,
  add constraint chemi_game_plays_check2 check (slot_no > 0 and (slot_kind = 'extra' or slot_no <= 7));

revoke all on function public.fan_daily_limits(uuid), public.chemi_free_plays(uuid) from public, anon, authenticated, service_role;
grant execute on function public.fan_daily_limits(uuid) to service_role;

-- The tier guide pages read the schedule in force instead of repeating the numbers.
create function public.read_fan_tier_policy() returns jsonb
language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object('policyVersion', a.policy_version,
      'stages', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('key', s.stage_key, 'minimumScore', s.minimum_score) order by s.stage_rank)
                            from public.reward_policy_tier_stages s where s.policy_version = a.policy_version), '[]'::jsonb),
      'freeGames', (select pg_catalog.jsonb_object_agg(t.name, l.free_games)
                      from unnest(array['Bronze','Silver','Gold','Platinum','Diamond']) t(name)
                      cross join lateral public.fan_tier_daily_limits(t.name) l))
    from public.reward_policy_activation a where a.singleton
$$;
revoke all on function public.read_fan_tier_policy() from public, anon, authenticated;
grant execute on function public.read_fan_tier_policy() to service_role;

-- Functions that run with their caller's rights need the new helpers granted to the owners of their callers.
do $$
declare caller record; helper text;
begin
  for caller in select distinct pg_get_userbyid(p.proowner) as owner_name from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prosecdef
      and p.prosrc ~ '(get_fan_effective_tier_for_score|get_fan_passport_stage_progress|fan_stage_input|fan_stage_input_creator|fan_account_stage_input)\s*\(' loop
    continue when caller.owner_name in ('anon', 'authenticated', 'service_role', current_user);
    foreach helper in array array['public.passport_stamp_tier(uuid,uuid)', 'public.passport_stamp_stage_progress(uuid,uuid)',
      'public.passport_stamp_stage_input(uuid,uuid)'] loop
      execute format('grant execute on function %s to %I', helper, caller.owner_name);
    end loop;
  end loop;
end $$;

-- Whichever way the pointer first moves to 4, every stage held at that moment is stored before it moves.
create function public.capture_fan_tier_stage_floors() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.fan_tier_stage_floors (app_user_id, celebrity_id, stage_rank, source_policy_version)
  select held.app_user_id, held.celebrity_id, held.stage_rank, old.policy_version
    from (select p.app_user_id, p.celebrity_id,
            -- The row still holds the old version here, so these read the old rules.
            case when old.policy_version = 3
              then (select s.stage_rank from public.reward_policy_tier_stages s
                     where s.policy_version = 3 and s.stage_key = public.get_fan_passport_stage(p.app_user_id, p.celebrity_id) ->> 'stageKey')
              else (select s.stage_rank from public.reward_policy_tier_stages s
                     where s.policy_version = 4 and s.subdivision = 1 and s.tier_name = public.get_fan_effective_tier(p.app_user_id, p.celebrity_id))
            end as stage_rank
          from public.fan_passports p) held
   where held.stage_rank > 1
  on conflict (app_user_id, celebrity_id) do update
    set stage_rank = greatest(public.fan_tier_stage_floors.stage_rank, excluded.stage_rank),
        source_policy_version = excluded.source_policy_version, captured_at = excluded.captured_at;
  return new;
end $$;
revoke all on function public.capture_fan_tier_stage_floors() from public, anon, authenticated, service_role;
create trigger capture_fan_tier_stage_floors before update on public.reward_policy_activation
for each row when (new.policy_version >= 4 and old.policy_version < 4)
execute function public.capture_fan_tier_stage_floors();

notify pgrst, 'reload schema';
commit;
