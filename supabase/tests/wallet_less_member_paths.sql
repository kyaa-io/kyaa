-- SESSION-WALLET-DECOUPLE-A1-1224: a member without a wallet row gets the wallet-not-ready refusal, not a half-written action,
-- and FLENO attendance does not read the wallet at all.
-- Run after the migrations: psql -X -v ON_ERROR_STOP=1 -f supabase/tests/wallet_less_member_paths.sql
begin;
do $$
declare
  suffix text:=extensions.gen_random_uuid()::text;
  owner uuid; failure text; creator uuid; stamps_before integer; reactions_before integer; reads_wallet text;
begin
  select app_user_id into owner from public.sync_privy_identity('did:privy:walletless-'||suffix,'walletless-'||suffix||'@example.test',91342,null);
  if owner is null or exists(select 1 from public.user_wallets where app_user_id=owner) then raise exception 'fixture member has a wallet'; end if;

  -- Community stamps (welcome, check-in and invite all go through the same wallet lookup).
  begin perform public.claim_welcome_community_stamp(owner); failure:=null;
  exception when others then failure:=sqlerrm; end;
  if failure is distinct from 'COMMUNITY_STAMP_WALLET_NOT_READY' then raise exception 'stamp claim without wallet: %',coalesce(failure,'no error'); end if;
  if exists(select 1 from public.community_stamps where app_user_id=owner) then raise exception 'a stamp was written without a wallet'; end if;

  -- Reaction (like): refused with P2_WALLET_NOT_READY before anything is written.
  select c.id into creator from public.celebrities c where c.status='published' and c.archived_at is null limit 1;
  if creator is not null then
    select count(*) into reactions_before from public.fan_reactions where app_user_id=owner;
    begin
      perform public.react_to_creator(owner,creator,extensions.gen_random_uuid(),extensions.gen_random_uuid(),'0x'||repeat('ab',32)); failure:=null;
    exception when others then failure:=sqlerrm; end;
    if failure is distinct from 'P2_WALLET_NOT_READY' then raise exception 'reaction without wallet: %',coalesce(failure,'no error'); end if;
    if (select count(*) from public.fan_reactions where app_user_id=owner)<>reactions_before then raise exception 'a reaction was written without a wallet'; end if;
  end if;

  -- Functions that refuse a missing wallet: a rewrite that drops the check would lower this count.
  if (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.prosrc like '%WALLET_NOT_READY%')<9 then
    raise exception 'fewer than nine functions refuse a missing wallet'; end if;

  -- FLENO attendance does not look at wallets.
  select string_agg(p.proname,',') into reads_wallet from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname like 'popup_stamp%' and (p.prosrc ilike '%user_wallets%' or p.prosrc like '%WALLET_NOT_READY%');
  if reads_wallet is not null then raise exception 'popup stamp reads the wallet: %',reads_wallet; end if;
end;
$$;
rollback;
