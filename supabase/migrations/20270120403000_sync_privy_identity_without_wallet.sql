-- A new member's row no longer waits for the embedded wallet to show up at Privy (SESSION-WALLET-DECOUPLE-A1-1224).
-- The same function keeps one body: a null wallet address skips only the wallet check, the user_wallets insert and the
-- welcome stamp (the user_wallets trigger and the next sync that carries the address issue it). The tombstone check, user lock,
-- app_users upsert, status check and the provider-owner checks of the callers all run for a member without a wallet too.
create or replace function public.sync_privy_identity_before_account_deletion(
  p_privy_user_id text,p_verified_email text,p_chain_id bigint,p_wallet_address text
) returns table(app_user_id uuid,wallet_id uuid)
language plpgsql security definer set search_path=public,extensions as $$
declare
  v_user public.app_users%rowtype;
  v_wallet public.user_wallets%rowtype;
  v_existing_owner uuid;
begin
  p_privy_user_id:=trim(p_privy_user_id);
  p_verified_email:=lower(trim(p_verified_email));
  p_wallet_address:=lower(trim(p_wallet_address));
  if p_privy_user_id='' then raise exception 'invalid privy user id' using errcode='22023'; end if;
  if p_verified_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'invalid verified email' using errcode='22023'; end if;
  if p_chain_id<=0 or (p_wallet_address is not null and p_wallet_address !~ '^0x[0-9a-f]{40}$') then
    raise exception 'invalid wallet' using errcode='22023'; end if;
  insert into public.app_users(privy_user_id,verified_email,last_authenticated_at)
    values(p_privy_user_id,p_verified_email,now())
    on conflict(privy_user_id) do update set
      verified_email=excluded.verified_email,last_authenticated_at=excluded.last_authenticated_at
    returning * into v_user;
  if v_user.status<>'active' then raise exception 'user disabled' using errcode='42501'; end if;
  if p_wallet_address is null then
    -- No wallet yet: report the one the member already has on this chain (null for a new member) and stop here.
    select * into v_wallet from public.user_wallets wallet
      where wallet.app_user_id=v_user.id and wallet.chain_id=p_chain_id;
    return query select v_user.id,v_wallet.id;
    return;
  end if;
  select wallet.app_user_id into v_existing_owner from public.user_wallets wallet
    where wallet.chain_id=p_chain_id and wallet.address=p_wallet_address;
  if v_existing_owner is not null and v_existing_owner<>v_user.id then
    raise exception 'wallet already linked' using errcode='23505'; end if;
  select * into v_wallet from public.user_wallets wallet
    where wallet.app_user_id=v_user.id and wallet.chain_id=p_chain_id for update;
  if found and v_wallet.address<>p_wallet_address then
    raise exception 'wallet relink requires review' using errcode='23514'; end if;
  insert into public.user_wallets(app_user_id,chain_id,address)
    values(v_user.id,p_chain_id,p_wallet_address)
    on conflict on constraint user_wallets_one_wallet_per_user_chain do update
      set updated_at=public.user_wallets.updated_at returning * into v_wallet;
  if p_chain_id=91342 then perform public.claim_welcome_community_stamp(v_user.id); end if;
  return query select v_user.id,v_wallet.id;
end $$;
