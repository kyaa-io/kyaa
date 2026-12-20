-- publish_onchain_verified_snapshot (20270120316000): header plus content-addressed ledger chunks.
begin;
do $$
declare s jsonb; p jsonb; a1 text := repeat('a',64); a2 text := repeat('b',64); t1 text := repeat('c',64); old_chunk text := repeat('d',64);
  f1 text := repeat('e',64); f2 text := repeat('f',64);
  chunks jsonb; result text;
begin
  if current_database()<>'byus_clean' or inet_server_addr() is not null then raise exception 'Disposable Unixsocket byus_clean required'; end if;
  if has_table_privilege('anon','public.onchain_verified_snapshot_chunk','SELECT')
    or has_table_privilege('authenticated','public.onchain_verified_snapshot_chunk','SELECT')
    or has_table_privilege('service_role','public.onchain_verified_snapshot_chunk','INSERT')
    or not has_table_privilege('service_role','public.onchain_verified_snapshot_chunk','SELECT')
    or has_function_privilege('anon','public.publish_onchain_verified_snapshot(jsonb,text[],text[],text[],jsonb,jsonb)','EXECUTE')
    or has_function_privilege('authenticated','public.publish_onchain_verified_snapshot(jsonb,text[],text[],text[],jsonb,jsonb)','EXECUTE')
    or not has_function_privilege('service_role','public.publish_onchain_verified_snapshot(jsonb,text[],text[],text[],jsonb,jsonb)','EXECUTE') then
    raise exception 'chunk privilege mismatch';
  end if;
  if (select array_to_string(proconfig, ',') from pg_proc where proname='publish_onchain_verified_snapshot') not like '%statement_timeout=30s%'
    or (select array_to_string(proconfig, ',') from pg_proc where proname='replace_onchain_verified_snapshot') not like '%statement_timeout=30s%' then
    raise exception 'save timeout lost';
  end if;
  delete from public.onchain_verified_snapshot; delete from public.onchain_dashboard_snapshot; delete from public.onchain_verified_snapshot_chunk;
  s:=jsonb_build_object('version',2,'network','GIWA Sepolia','chainId',91342,'hubAddress','0x'||repeat('1',40),
    'environmentId','0x'||repeat('1',64),'schemaUid','0x'||repeat('2',64),'fromBlock','1','blockNumber','100','blockHash','0x'||repeat('3',64),
    'blockTimestamp',clock_timestamp()-interval '2 minutes','generatedAt',clock_timestamp()-interval '1 minute',
    'deployments','[]'::jsonb,'business','null'::jsonb,'businessUnavailableReason','cross_hub_source_collision','raw','{}'::jsonb,'excludedQaWallets','[]'::jsonb,
    'excludedQaActions',0,'historicalActions',0,'actions','[]'::jsonb,'transactions','[]'::jsonb);
  p:=jsonb_build_object('configFingerprint',repeat('a',64),'snapshot',s);
  chunks:=jsonb_build_array(jsonb_build_object('digest',a1,'kind','actions','items','[{"n":1}]'::jsonb),
    jsonb_build_object('digest',a2,'kind','actions','items','[{"n":2}]'::jsonb), jsonb_build_object('digest',t1,'kind','transactions','items','[{"t":1}]'::jsonb),
    jsonb_build_object('digest',f1,'kind','facts','items','[null]'::jsonb));

  -- First publication carries every chunk.
  if public.publish_onchain_verified_snapshot(p,array[a1,a2],array[f1,f1],array[t1],chunks,null)<>'updated' then raise exception 'first publication failed'; end if;
  if (select count(*) from public.onchain_verified_snapshot_chunk)<>4
    or (select action_chunks from public.onchain_verified_snapshot)<>array[a1,a2]
    or (select fact_chunks from public.onchain_verified_snapshot)<>array[f1,f1]
    or (select transaction_chunks from public.onchain_verified_snapshot)<>array[t1] then raise exception 'chunks not stored'; end if;

  -- The facts are resealed every run: the next publication sends only a new fact chunk.
  p:=jsonb_set(jsonb_set(p,'{snapshot,blockNumber}','"100"'),'{snapshot,generatedAt}',to_jsonb(clock_timestamp()-interval '50 seconds'));
  result:=public.publish_onchain_verified_snapshot(p,array[a1,a2],array[f2,f2],array[t1],
      jsonb_build_array(jsonb_build_object('digest',f2,'kind','facts','items','[{"digest":"x"}]'::jsonb)),null);
  if result<>'updated' or (select fact_chunks from public.onchain_verified_snapshot)<>array[f2,f2] then
    raise exception 'fact-only publication failed: %', result; end if;
  -- Fact chunks must match the action chunks one to one, and a missing fact chunk is missing.
  begin
    perform public.publish_onchain_verified_snapshot(p,array[a1,a2],array[f2],array[t1],'[]'::jsonb,null);
    raise exception 'fact count mismatch accepted';
  exception when others then if sqlerrm='fact count mismatch accepted' then raise; end if; end;
  if public.publish_onchain_verified_snapshot(jsonb_set(p,'{snapshot,blockNumber}','"102"'),array[a1,a2],array[f2,a1],array[t1],'[]'::jsonb,null)<>'missing_chunks'
    then raise exception 'action chunk accepted as facts'; end if;

  -- An unchanged ledger: the header alone, no chunk.
  p:=jsonb_set(jsonb_set(p,'{snapshot,blockNumber}','"101"'),'{snapshot,generatedAt}',to_jsonb(clock_timestamp()-interval '30 seconds'));
  if public.publish_onchain_verified_snapshot(p,array[a1,a2],array[f1,f1],array[t1],'[]'::jsonb,null)<>'updated' then raise exception 'header-only publication failed'; end if;
  if (select block_number from public.onchain_verified_snapshot)<>101 then raise exception 'header-only publication not stored'; end if;

  -- A chunk the database does not hold: nothing changes, the caller is told to send it.
  if public.publish_onchain_verified_snapshot(jsonb_set(p,'{snapshot,blockNumber}','"102"'),array[a1,old_chunk],array[f1,f1],array[t1],'[]'::jsonb,null)<>'missing_chunks'
    then raise exception 'missing chunk accepted'; end if;
  -- A digest stored under the other kind is missing too.
  if public.publish_onchain_verified_snapshot(jsonb_set(p,'{snapshot,blockNumber}','"102"'),array[a1,t1],array[f1,f1],array[t1],'[]'::jsonb,null)<>'missing_chunks'
    then raise exception 'chunk of another kind accepted'; end if;
  if (select block_number from public.onchain_verified_snapshot)<>101 then raise exception 'missing chunk changed the row'; end if;

  -- An older block is stale and keeps the row.
  if public.publish_onchain_verified_snapshot(jsonb_set(p,'{snapshot,blockNumber}','"99"'),array[a1],array[f1],array[t1],'[]'::jsonb,null)<>'stale'
    then raise exception 'older block accepted'; end if;
  if (select action_chunks from public.onchain_verified_snapshot)<>array[a1,a2] then raise exception 'stale publication changed chunks'; end if;

  -- The header must not carry the ledger, and every chunk must be well formed.
  foreach chunks in array array[
    jsonb_build_array(jsonb_build_object('digest','short','kind','actions','items','[]'::jsonb)),
    jsonb_build_array(jsonb_build_object('digest',old_chunk,'kind','other','items','[]'::jsonb)),
    jsonb_build_array(jsonb_build_object('digest',old_chunk,'kind','actions','items','{}'::jsonb)),
    jsonb_build_array(jsonb_build_object('digest',old_chunk,'kind','actions','items','[]'::jsonb,'private','x')),
    '{}'::jsonb] loop
    begin
      perform public.publish_onchain_verified_snapshot(jsonb_set(p,'{snapshot,blockNumber}','"103"'),array[a1],array[f1],array[t1],chunks,null);
      raise exception 'invalid chunk accepted';
    exception when others then if sqlerrm='invalid chunk accepted' then raise; end if; end;
  end loop;
  begin
    perform public.publish_onchain_verified_snapshot(jsonb_set(p,'{snapshot,actions}','[{"n":1}]'),array[a1],array[f1],array[t1],'[]'::jsonb,null);
    raise exception 'header with ledger accepted';
  exception when others then if sqlerrm='header with ledger accepted' then raise; end if; end;
  begin
    perform public.publish_onchain_verified_snapshot(p,array['x'],array[f1],array[t1],'[]'::jsonb,null);
    raise exception 'malformed digest accepted';
  exception when others then if sqlerrm='malformed digest accepted' then raise; end if; end;

  -- A chunk unused for an hour and not referenced is removed; a referenced one stays.
  insert into public.onchain_verified_snapshot_chunk(digest,kind,items,used_at) values(old_chunk,'actions','[]',clock_timestamp()-interval '2 hours');
  update public.onchain_verified_snapshot_chunk set used_at=clock_timestamp()-interval '2 hours' where digest=a2;
  p:=jsonb_set(jsonb_set(p,'{snapshot,blockNumber}','"104"'),'{snapshot,generatedAt}',to_jsonb(clock_timestamp()-interval '20 seconds'));
  result:=public.publish_onchain_verified_snapshot(p,array[a1,a2],array[f1,f1],array[t1],'[]'::jsonb,null);
  if result<>'updated' or exists(select 1 from public.onchain_verified_snapshot_chunk where digest=old_chunk)
    or not exists(select 1 from public.onchain_verified_snapshot_chunk where digest=a2) then raise exception 'chunk cleanup wrong'; end if;

  -- A task of the previous release writes the whole ledger: the chunk digests are cleared with it.
  s:=jsonb_set(jsonb_set(p->'snapshot','{blockNumber}','"105"'),'{actions}','[{"n":1},{"n":2}]');
  if not public.replace_onchain_verified_snapshot(jsonb_build_object('configFingerprint',repeat('a',64),'snapshot',s),null) then raise exception 'legacy publication failed'; end if;
  if (select action_chunks from public.onchain_verified_snapshot) is not null or (select transaction_chunks from public.onchain_verified_snapshot) is not null
    or (select fact_chunks from public.onchain_verified_snapshot) is not null
    or (select jsonb_array_length(public_payload->'snapshot'->'actions') from public.onchain_verified_snapshot)<>2 then raise exception 'legacy publication kept chunk digests'; end if;
end $$;
rollback;
