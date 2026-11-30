-- FB-1201-STAMP-COUNT-ISSUED: the policy 4 tier counts issued stamps, the number the screens show as 누적 스탬프, instead
-- of filled passport slots (the user's 11/25 words: tier per creator by cumulative stamps). Issued means every unrevoked
-- stamp of the fan for the creator, social stamps left out (community_stamp_counts_for_tier, 20270116040005). Only the
-- legacy issuer leaves a counting stamp without a slot (attendance and share before the mission book, and first_comment,
-- which has no slot kind). The nine kinds of the first page (true fan, Gold gate) and the x/9 page progress stay on slots,
-- and the stored floors (fan_tier_stage_floors) are untouched, so no stage goes down: every slotted counting stamp is
-- still counted. Without a passport nothing is counted, as before.
-- The screens that show the total leave the same social stamps out in 20270117980100.
-- The home ranking build is patched in place, so this file applies on top of 20270117930100 and of the faster
-- 20270117970000. 20270117970000 checks the old body and must be applied before this file.
-- Rollback: supabase/rollback/20270117980000_issued_stamp_tier_count.sql (apply 20270117980100's rollback first).
begin;
set local lock_timeout = '5s';

-- The one rule of 20270116040005 now runs inside readers that PostgreSQL 17 plans again on every call (the home ranking
-- asks once per passport). Without SET and marked stable, which its enum-to-text cast is, it is inlined into the calling
-- query instead of adding a function layer. Its body and grants do not change.
alter function public.community_stamp_counts_for_tier(public.community_stamp_kind, text) stable;
alter function public.community_stamp_counts_for_tier(public.community_stamp_kind, text) reset search_path;

-- Cumulative stamps of one fan and creator (while a passport exists) and the distinct kinds on its first page, in one join
-- like before: a stamp sits in at most one slot (passport_page_slots_stamp_key), so the join repeats no stamp.
create or replace function public.passport_stamp_counts(p_user uuid, p_celebrity uuid, out stamps integer, out first_page_kinds integer)
language sql stable security definer set search_path = '' as $$
  select (count(*) filter (where public.community_stamp_counts_for_tier(s.kind, s.source_key)))::integer,
         (count(distinct s.kind) filter (where slot.page_no = 1))::integer
    from public.fan_passports p
    join public.community_stamps s on s.app_user_id = p.app_user_id and s.celebrity_id = p.celebrity_id and s.revoked_at is null
    left join public.passport_page_slots slot on slot.stamp_id = s.id and slot.passport_id = p.id
   where p.app_user_id = p_user and p.celebrity_id = p_celebrity
$$;

-- The same total for the wallet's "스탬프 보유". A function of its own, so the roadmap answer keeps its keys.
create function public.read_passport_stamp_total(p_user uuid, p_celebrity uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select c.stamps from public.passport_stamp_counts(p_user, p_celebrity) c
$$;
revoke all on function public.read_passport_stamp_total(uuid, uuid) from public, anon, authenticated;
grant execute on function public.read_passport_stamp_total(uuid, uuid) to service_role;

do $patch$
declare p record; d text;
begin
  for p in select * from (values
    -- The next tier bonus progress counted every filled slot.
    ('public.read_dukjil_b3_today(uuid,uuid,public.dukjil_policy_versions)',
     $o$'progress', least(filled, m.minimum_score - 1)$o$,
     $n$'progress', least(public.read_passport_stamp_total(p_user, p_celebrity), m.minimum_score - 1)$n$),
    -- The home 찐팬 ranking: a stamp is an issued stamp of a counted creator the fan holds a passport for.
    ('public.build_home_stamp_rankings(date,timestamptz)',
     $o$      join public.passport_page_slots slot on slot.passport_id = p.id
      join public.community_stamps s on s.id = slot.stamp_id and s.revoked_at is null and s.issued_at <= p_now
$o$,
     $n$      join public.community_stamps s on s.app_user_id = p.app_user_id and s.celebrity_id = p.celebrity_id
        and s.revoked_at is null and s.issued_at <= p_now and public.community_stamp_counts_for_tier(s.kind, s.source_key)
$n$)
  ) v(fn, old_text, new_text) loop
    d := pg_get_functiondef(p.fn::regprocedure);
    if (length(d) - length(replace(d, p.old_text, ''))) / length(p.old_text) <> 1 then
      raise exception 'ISSUED_STAMP_ANCHOR: % does not hold "%" exactly once', p.fn, p.old_text;
    end if;
    execute replace(d, p.old_text, p.new_text);
  end loop;
end
$patch$;

-- A stamp now moves the tier without touching a slot, so issuing and revoking one records the change and pays a rise's
-- bonus in the same transaction, like the slot triggers (20261220034000). The shared row function reads the stamp's own
-- fan and creator; an account-wide stamp has no creator and the sync returns before any lock.
create trigger zzz_fan_tier_sync_stamp after insert on public.community_stamps
  for each row when (new.celebrity_id is not null) execute function public.zzz_fan_tier_sync_row();
create trigger zzz_fan_tier_sync_stamp_void after update of revoked_at on public.community_stamps
  for each row when (old.revoked_at is distinct from new.revoked_at and new.celebrity_id is not null)
  execute function public.zzz_fan_tier_sync_row();

-- Owners can differ on AWS: each function's owner must be able to run what it now calls. The home build step runs with
-- the rights of the daily build.
do $$
declare owner_name name;
begin
  perform public.b3_owner_execute('public.passport_stamp_counts(uuid,uuid)', array['public.community_stamp_counts_for_tier(public.community_stamp_kind,text)']);
  perform public.b3_owner_execute('public.read_passport_stamp_total(uuid,uuid)', array['public.passport_stamp_counts(uuid,uuid)']);
  perform public.b3_owner_execute('public.read_dukjil_b3_today(uuid,uuid,public.dukjil_policy_versions)', array['public.read_passport_stamp_total(uuid,uuid)']);
  perform public.b3_owner_execute('public.build_home_metric_rankings(date,timestamptz)', array['public.community_stamp_counts_for_tier(public.community_stamp_kind,text)']);
end $$;

notify pgrst, 'reload schema';
commit;
