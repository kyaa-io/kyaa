-- The 10-minute on-chain refresh sent its whole verified publication (about 39 MB of jsonb: 27k actions and 27k transactions
-- on 2026-12-20) to replace_onchain_verified_snapshot every run. For the 20 s of that call the production database lost
-- about 530 MB of free memory and went to swap, and every other request slowed down (FIX-NOTIF-MAINT-TIMEOUT-1221).
-- The ledger arrays now live in content-addressed chunks: a refresh sends the small header and only the chunks the
-- database does not hold yet. The ledger only grows at its end, so an unchanged ledger sends no action or transaction
-- chunk and a new action sends one of each. The verifier seals every action fact to the block of its run, so the facts
-- (about 2.6 MB) are kept apart from the actions and change every run. Readers join the chunks back into the same publication.
begin;
set local lock_timeout = '5s';

create table public.onchain_verified_snapshot_chunk (
  digest text primary key check (digest ~ '^[a-f0-9]{64}$'),
  kind text not null check (kind in ('actions', 'transactions', 'facts')),
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  used_at timestamptz not null default now()
);
alter table public.onchain_verified_snapshot_chunk enable row level security;
revoke all on public.onchain_verified_snapshot_chunk from public, anon, authenticated, service_role;
grant select on public.onchain_verified_snapshot_chunk to service_role;

-- All null: public_payload holds the whole ledger (a publication of the previous writer). All set: the ledger arrays of
-- public_payload are empty and these ordered digests name its chunks. Fact chunk n holds the facts of action chunk n,
-- one entry (or null) per action.
alter table public.onchain_verified_snapshot
  add column action_chunks text[],
  add column fact_chunks text[],
  add column transaction_chunks text[],
  add constraint onchain_verified_snapshot_chunks_set check (
    (action_chunks is null) = (transaction_chunks is null) and (action_chunks is null) = (fact_chunks is null));

create function public.publish_onchain_verified_snapshot(
  p_public_payload jsonb, p_action_chunks text[], p_fact_chunks text[], p_transaction_chunks text[], p_new_chunks jsonb, p_dashboard_payload jsonb)
returns text language plpgsql security definer set search_path = '' set statement_timeout = '30s' as $$
declare s jsonb := p_public_payload->'snapshot'; changed boolean; referenced text[];
begin
  -- The same header checks as replace_onchain_verified_snapshot; the ledger arrays travel as chunks.
  if (jsonb_typeof(p_public_payload)='object'
    and p_public_payload ?& array['configFingerprint','snapshot']
    and p_public_payload-array['configFingerprint','snapshot']='{}'::jsonb
    and p_public_payload->>'configFingerprint' ~ '^[a-f0-9]{64}$'
    and jsonb_typeof(s)='object' and s->>'version'='2' and s->>'chainId'='91342'
    and s ?& array['version','network','chainId','hubAddress','environmentId','schemaUid','fromBlock','blockNumber','blockHash',
      'blockTimestamp','generatedAt','deployments','business','raw','excludedQaWallets','excludedQaActions','historicalActions','actions','transactions']
    and s-array['version','network','chainId','hubAddress','environmentId','schemaUid','fromBlock','blockNumber','blockHash',
      'blockTimestamp','generatedAt','deployments','business','businessUnavailableReason','raw','excludedQaWallets','excludedQaActions','historicalActions','actions','transactions']='{}'::jsonb
    and s->>'blockNumber' ~ '^(0|[1-9][0-9]{0,77})$' and s->>'fromBlock' ~ '^(0|[1-9][0-9]{0,77})$'
    and s->>'blockHash' ~ '^0x[0-9a-fA-F]{64}$'
    and s->'actions'='[]'::jsonb and s->'transactions'='[]'::jsonb
    and jsonb_typeof(s->'deployments')='array' and jsonb_typeof(s->'raw')='object'
    and s->>'generatedAt' is not null and s->>'blockTimestamp' is not null
    and p_action_chunks is not null and p_fact_chunks is not null and p_transaction_chunks is not null
    and cardinality(p_fact_chunks) = cardinality(p_action_chunks)
    and array_position(p_action_chunks, null) is null and array_position(p_fact_chunks, null) is null
    and array_position(p_transaction_chunks, null) is null
    and not exists (select 1 from unnest(p_action_chunks || p_fact_chunks || p_transaction_chunks) digest where digest !~ '^[a-f0-9]{64}$')
    and jsonb_typeof(p_new_chunks)='array'
    and not exists (select 1 from jsonb_array_elements(p_new_chunks) chunk
      where jsonb_typeof(chunk)<>'object' or chunk-array['digest','kind','items']<>'{}'::jsonb
        or coalesce(chunk->>'digest','') !~ '^[a-f0-9]{64}$' or coalesce(chunk->>'kind','') not in ('actions','transactions','facts')
        or jsonb_typeof(chunk->'items') is distinct from 'array')) is not true then
    raise exception 'VERIFIED_SNAPSHOT_INVALID';
  end if;
  if (s->>'blockNumber')::numeric < (s->>'fromBlock')::numeric
    or (s->>'generatedAt')::timestamptz > clock_timestamp()
    or (s->>'generatedAt')::timestamptz < clock_timestamp()-interval '15 minutes'
    or (s->>'blockTimestamp')::timestamptz > (s->>'generatedAt')::timestamptz then
    raise exception 'VERIFIED_SNAPSHOT_INVALID';
  end if;
  if s->'business'='null'::jsonb then
    if p_dashboard_payload is not null or s->>'businessUnavailableReason' is distinct from 'cross_hub_source_collision' then
      raise exception 'VERIFIED_SNAPSHOT_PROJECTION_INVALID';
    end if;
  elsif (jsonb_typeof(s->'business')='object' and not (s ? 'businessUnavailableReason')
    and jsonb_typeof(p_dashboard_payload)='object'
    and p_dashboard_payload->>'configFingerprint'=p_public_payload->>'configFingerprint'
    and p_dashboard_payload->'metrics'=s->'business'
    and p_dashboard_payload->'deployments'=s->'deployments'
    and p_dashboard_payload->>'verifiedAt'=s->>'generatedAt'
    and p_dashboard_payload->>'blockNumber'=s->>'blockNumber'
    and lower(p_dashboard_payload->>'blockHash')=lower(s->>'blockHash')
    and p_dashboard_payload->>'blockTimestamp'=s->>'blockTimestamp'
    and p_dashboard_payload->>'network'=s->>'network'
    and p_dashboard_payload->>'chainId'=s->>'chainId') is not true then
    raise exception 'VERIFIED_SNAPSHOT_PROJECTION_INVALID';
  end if;

  -- A digest names its content, so a chunk that is already stored is kept as it is.
  insert into public.onchain_verified_snapshot_chunk(digest, kind, items)
  select chunk->>'digest', chunk->>'kind', chunk->'items' from jsonb_array_elements(p_new_chunks) chunk
  on conflict (digest) do nothing;
  referenced := p_action_chunks || p_fact_chunks || p_transaction_chunks;
  update public.onchain_verified_snapshot_chunk set used_at = clock_timestamp() where digest = any(referenced);
  -- The caller sends only the chunks it found stored; one removed since then is sent again on its retry.
  if exists (select 1 from unnest(p_action_chunks) wanted(digest) where not exists (
      select 1 from public.onchain_verified_snapshot_chunk chunk where chunk.digest = wanted.digest and chunk.kind = 'actions'))
    or exists (select 1 from unnest(p_fact_chunks) wanted(digest) where not exists (
      select 1 from public.onchain_verified_snapshot_chunk chunk where chunk.digest = wanted.digest and chunk.kind = 'facts'))
    or exists (select 1 from unnest(p_transaction_chunks) wanted(digest) where not exists (
      select 1 from public.onchain_verified_snapshot_chunk chunk where chunk.digest = wanted.digest and chunk.kind = 'transactions')) then
    return 'missing_chunks';
  end if;

  insert into public.onchain_verified_snapshot as stored(id,public_payload,dashboard_payload,block_number,block_hash,verified_at,action_chunks,fact_chunks,transaction_chunks)
  values(true,p_public_payload,p_dashboard_payload,(s->>'blockNumber')::numeric,lower(s->>'blockHash'),(s->>'generatedAt')::timestamptz,p_action_chunks,p_fact_chunks,p_transaction_chunks)
  on conflict(id) do update set public_payload=excluded.public_payload,dashboard_payload=excluded.dashboard_payload,
    block_number=excluded.block_number,block_hash=excluded.block_hash,verified_at=excluded.verified_at,
    action_chunks=excluded.action_chunks,fact_chunks=excluded.fact_chunks,transaction_chunks=excluded.transaction_chunks
  where excluded.block_number>stored.block_number
    or (excluded.block_number=stored.block_number and excluded.block_hash=stored.block_hash and excluded.verified_at>=stored.verified_at)
  returning true into changed;
  if not coalesce(changed,false) then return 'stale'; end if;
  if p_dashboard_payload is null then
    delete from public.onchain_dashboard_snapshot where block_number <= (s->>'blockNumber')::numeric;
  else
    perform public.replace_onchain_dashboard_snapshot(p_dashboard_payload);
  end if;
  -- A reader takes the header and then its chunks: keep an unreferenced chunk for an hour after its last use.
  delete from public.onchain_verified_snapshot_chunk
  where used_at < clock_timestamp() - interval '1 hour' and not (digest = any(referenced));
  return 'updated';
end $$;
revoke all on function public.publish_onchain_verified_snapshot(jsonb,text[],text[],text[],jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.publish_onchain_verified_snapshot(jsonb,text[],text[],text[],jsonb,jsonb) to service_role;

-- A task still running the previous release writes the whole ledger into public_payload: clear the chunk digests with it,
-- so readers do not take the arrays of an older publication. The body is otherwise that of 20261208061000 and keeps the
-- 30 s limit of 20270120152000.
create or replace function public.replace_onchain_verified_snapshot(p_public_payload jsonb, p_dashboard_payload jsonb)
returns boolean language plpgsql security definer set search_path='' set statement_timeout = '30s' as $$
declare s jsonb := p_public_payload->'snapshot'; changed boolean;
begin
  if (jsonb_typeof(p_public_payload)='object'
    and p_public_payload ?& array['configFingerprint','snapshot']
    and p_public_payload-array['configFingerprint','snapshot']='{}'::jsonb
    and p_public_payload->>'configFingerprint' ~ '^[a-f0-9]{64}$'
    and jsonb_typeof(s)='object' and s->>'version'='2' and s->>'chainId'='91342'
    and s ?& array['version','network','chainId','hubAddress','environmentId','schemaUid','fromBlock','blockNumber','blockHash',
      'blockTimestamp','generatedAt','deployments','business','raw','excludedQaWallets','excludedQaActions','historicalActions','actions','transactions']
    and s-array['version','network','chainId','hubAddress','environmentId','schemaUid','fromBlock','blockNumber','blockHash',
      'blockTimestamp','generatedAt','deployments','business','businessUnavailableReason','raw','excludedQaWallets','excludedQaActions','historicalActions','actions','transactions']='{}'::jsonb
    and s->>'blockNumber' ~ '^(0|[1-9][0-9]{0,77})$' and s->>'fromBlock' ~ '^(0|[1-9][0-9]{0,77})$'
    and s->>'blockHash' ~ '^0x[0-9a-fA-F]{64}$'
    and jsonb_typeof(s->'actions')='array' and jsonb_typeof(s->'transactions')='array'
    and jsonb_typeof(s->'deployments')='array' and jsonb_typeof(s->'raw')='object'
    and s->>'generatedAt' is not null and s->>'blockTimestamp' is not null) is not true then
    raise exception 'VERIFIED_SNAPSHOT_INVALID';
  end if;
  if (s->>'blockNumber')::numeric < (s->>'fromBlock')::numeric
    or (s->>'generatedAt')::timestamptz > clock_timestamp()
    or (s->>'generatedAt')::timestamptz < clock_timestamp()-interval '15 minutes'
    or (s->>'blockTimestamp')::timestamptz > (s->>'generatedAt')::timestamptz then
    raise exception 'VERIFIED_SNAPSHOT_INVALID';
  end if;
  if s->'business'='null'::jsonb then
    if p_dashboard_payload is not null or s->>'businessUnavailableReason' is distinct from 'cross_hub_source_collision' then
      raise exception 'VERIFIED_SNAPSHOT_PROJECTION_INVALID';
    end if;
  elsif (jsonb_typeof(s->'business')='object' and not (s ? 'businessUnavailableReason')
    and jsonb_typeof(p_dashboard_payload)='object'
    and p_dashboard_payload->>'configFingerprint'=p_public_payload->>'configFingerprint'
    and p_dashboard_payload->'metrics'=s->'business'
    and p_dashboard_payload->'deployments'=s->'deployments'
    and p_dashboard_payload->>'verifiedAt'=s->>'generatedAt'
    and p_dashboard_payload->>'blockNumber'=s->>'blockNumber'
    and lower(p_dashboard_payload->>'blockHash')=lower(s->>'blockHash')
    and p_dashboard_payload->>'blockTimestamp'=s->>'blockTimestamp'
    and p_dashboard_payload->>'network'=s->>'network'
    and p_dashboard_payload->>'chainId'=s->>'chainId') is not true then
    raise exception 'VERIFIED_SNAPSHOT_PROJECTION_INVALID';
  end if;

  insert into public.onchain_verified_snapshot as stored(id,public_payload,dashboard_payload,block_number,block_hash,verified_at)
  values(true,p_public_payload,p_dashboard_payload,(s->>'blockNumber')::numeric,lower(s->>'blockHash'),(s->>'generatedAt')::timestamptz)
  on conflict(id) do update set public_payload=excluded.public_payload,dashboard_payload=excluded.dashboard_payload,
    block_number=excluded.block_number,block_hash=excluded.block_hash,verified_at=excluded.verified_at,
    action_chunks=null,fact_chunks=null,transaction_chunks=null
  where excluded.block_number>stored.block_number
    or (excluded.block_number=stored.block_number and excluded.block_hash=stored.block_hash and excluded.verified_at>=stored.verified_at)
  returning true into changed;
  if not coalesce(changed,false) then return false; end if;
  if p_dashboard_payload is null then
    delete from public.onchain_dashboard_snapshot where block_number <= (s->>'blockNumber')::numeric;
  else
    perform public.replace_onchain_dashboard_snapshot(p_dashboard_payload);
  end if;
  return true;
end $$;

-- PostgREST reads new functions, columns and function settings when it loads its schema cache.
notify pgrst, 'reload schema';
commit;
