-- Undo 20270117980000: the tier counts filled passport slots again. Roll the web back first (the roadmap asks for
-- read_passport_stamp_total) and apply the rollback of 20270117980100 first. A stage reached by counting issued stamps is
-- stored as a floor before the count changes back, so nobody goes down. Floors and tier history rows stay.
begin;
set local lock_timeout = '5s';

insert into public.fan_tier_stage_floors (app_user_id, celebrity_id, stage_rank, source_policy_version)
select held.app_user_id, held.celebrity_id, held.stage_rank, 4
  from (select p.app_user_id, p.celebrity_id, public.passport_stamp_stage_rank(p.app_user_id, p.celebrity_id) as stage_rank
          from public.fan_passports p
          join public.reward_policy_activation a on a.singleton and a.policy_version >= 4) held
 where held.stage_rank > 1
on conflict (app_user_id, celebrity_id) do update
  set stage_rank = excluded.stage_rank, source_policy_version = excluded.source_policy_version,
      captured_at = pg_catalog.clock_timestamp()
  where public.fan_tier_stage_floors.stage_rank < excluded.stage_rank;

drop trigger zzz_fan_tier_sync_stamp on public.community_stamps;
drop trigger zzz_fan_tier_sync_stamp_void on public.community_stamps;

do $undo$
declare p record; d text;
begin
  for p in select * from (values
    ('public.read_dukjil_b3_today(uuid,uuid,public.dukjil_policy_versions)',
     $o$'progress', least(public.read_passport_stamp_total(p_user, p_celebrity), m.minimum_score - 1)$o$,
     $n$'progress', least(filled, m.minimum_score - 1)$n$),
    ('public.build_home_stamp_rankings(date,timestamptz)',
     $o$      join public.community_stamps s on s.app_user_id = p.app_user_id and s.celebrity_id = p.celebrity_id
        and s.revoked_at is null and s.issued_at <= p_now and public.community_stamp_counts_for_tier(s.kind, s.source_key)
$o$,
     $n$      join public.passport_page_slots slot on slot.passport_id = p.id
      join public.community_stamps s on s.id = slot.stamp_id and s.revoked_at is null and s.issued_at <= p_now
$n$)
  ) v(fn, old_text, new_text) loop
    d := pg_get_functiondef(p.fn::regprocedure);
    if (length(d) - length(replace(d, p.old_text, ''))) / length(p.old_text) <> 1 then
      raise exception 'ISSUED_STAMP_ROLLBACK_ANCHOR: % does not hold "%" exactly once', p.fn, p.old_text;
    end if;
    execute replace(d, p.old_text, p.new_text);
  end loop;
end
$undo$;

create or replace function public.passport_stamp_counts(p_user uuid, p_celebrity uuid, out stamps integer, out first_page_kinds integer)
language sql stable security definer set search_path = '' as $$
  select count(*)::integer, (count(distinct s.kind) filter (where slot.page_no = 1))::integer
    from public.fan_passports p
    join public.passport_page_slots slot on slot.passport_id = p.id
    join public.community_stamps s on s.id = slot.stamp_id and s.revoked_at is null
   where p.app_user_id = p_user and p.celebrity_id = p_celebrity
$$;

drop function public.read_passport_stamp_total(uuid, uuid);

alter function public.community_stamp_counts_for_tier(public.community_stamp_kind, text) immutable;
alter function public.community_stamp_counts_for_tier(public.community_stamp_kind, text) set search_path = '';

notify pgrst, 'reload schema';
commit;
