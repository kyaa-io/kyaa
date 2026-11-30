-- STAR-ALWAYS-1129: the way back for filled-in stars, kept in the schema history instead of in an operator's SQL file
-- because it has to switch the append-only guards off for the length of its transaction.
-- It removes only stars with backfilled_at whose mint has not been taken up (no signature, transaction, receipt, attempt
-- or daily admission), together with their first-like stamp, activity and queued job. Everything else stays and is counted.
-- It runs with the caller's rights: only the owner of those tables can switch the guards, and no API role may call it.
begin;
set local lock_timeout = '5s';

create function public.fan_star_backfill_undo() returns jsonb language plpgsql set search_path='' as $$
declare v_stars uuid[]; v_outbox uuid[]; v_jobs uuid[]; v_occurrences uuid[]; v_deleted bigint; v_kept bigint;
begin
  -- Workers claim with skip locked, so a row locked here cannot be dispatched before this transaction ends.
  perform 1 from public.fan_action_outbox o where o.id in
    (select r.fan_action_outbox_id from public.fan_reactions r where r.backfilled_at is not null) for update;
  perform 1 from public.blockchain_jobs j where j.id in
    (select r.blockchain_job_id from public.fan_reactions r where r.backfilled_at is not null) for update;

  select coalesce(array_agg(r.id),'{}'), coalesce(array_agg(r.fan_action_outbox_id) filter (where r.fan_action_outbox_id is not null),'{}'),
         coalesce(array_agg(r.blockchain_job_id) filter (where r.blockchain_job_id is not null),'{}')
    into v_stars, v_outbox, v_jobs
    from public.fan_reactions r
   where r.backfilled_at is not null and r.mint_status in ('queued','retryable')
     and (exists(select 1 from public.fan_action_outbox o where o.id=r.fan_action_outbox_id and o.status in ('PENDING','RETRYING')
            and o.signed_transaction is null and o.tx_hash is null
            and not exists(select 1 from public.fan_action_dispatch_reservations d where d.outbox_id=o.id)
            and not exists(select 1 from public.fan_action_chain_receipts c where c.outbox_id=o.id)
            and not exists(select 1 from public.fan_action_receipt_history h where h.outbox_id=o.id))
       or exists(select 1 from public.blockchain_jobs j where j.id=r.blockchain_job_id and j.status in ('PENDING','RETRYING')
            and j.tx_hash is null and not (j.payload ? 'workerSubmission')
            and not exists(select 1 from public.mint_dispatch_budget_reservations d where d.job_id=j.id)
            and not exists(select 1 from public.blockchain_job_attempt_history h where h.blockchain_job_id=j.id)));

  alter table public.first_reaction_stamps disable trigger first_reaction_stamps_immutable;
  alter table public.fan_activities disable trigger fan_activities_append_only;
  alter table public.fan_reactions disable trigger fan_reactions_business_immutable;
  alter table public.fan_action_outbox disable trigger fan_action_outbox_immutable;
  alter table public.fan_action_occurrences disable trigger fan_action_occurrences_immutable;

  delete from public.first_reaction_stamps s where s.reaction_id=any(v_stars);
  delete from public.fan_activities a where a.activity_type='first_reaction' and a.source_type='fan_reaction' and a.source_id=any(v_stars);
  delete from public.fan_reactions r where r.id=any(v_stars);
  get diagnostics v_deleted = row_count;
  if v_deleted<>cardinality(v_stars) then
    raise exception 'FAN_STAR_UNDO_COUNT_MISMATCH targets=% deleted=%',cardinality(v_stars),v_deleted;
  end if;
  select coalesce(array_agg(o.occurrence_row_id),'{}') into v_occurrences from public.fan_action_outbox o where o.id=any(v_outbox);
  delete from public.fan_action_credentials c where c.outbox_id=any(v_outbox);
  delete from public.fan_action_outbox o where o.id=any(v_outbox);
  delete from public.fan_action_occurrences o where o.id=any(v_occurrences);
  delete from public.blockchain_jobs j where j.id=any(v_jobs);

  alter table public.first_reaction_stamps enable trigger first_reaction_stamps_immutable;
  alter table public.fan_activities enable trigger fan_activities_append_only;
  alter table public.fan_reactions enable trigger fan_reactions_business_immutable;
  alter table public.fan_action_outbox enable trigger fan_action_outbox_immutable;
  alter table public.fan_action_occurrences enable trigger fan_action_occurrences_immutable;

  select count(*) into v_kept from public.fan_reactions where backfilled_at is not null;
  return jsonb_build_object('deleted',v_deleted,'keptAlreadyDispatched',v_kept);
end $$;

revoke all on function public.fan_star_backfill_undo() from public,anon,authenticated,service_role;

notify pgrst, 'reload schema';
commit;
