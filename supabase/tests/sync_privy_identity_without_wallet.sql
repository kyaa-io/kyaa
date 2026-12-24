-- SESSION-WALLET-DECOUPLE-A1-1224: a member row can be created and synced again without a wallet address.
-- Run after the migrations: psql -X -v ON_ERROR_STOP=1 -f supabase/tests/sync_privy_identity_without_wallet.sql
begin;
create function pg_temp.assert_that(value boolean,message text) returns void language plpgsql as $$
begin if value is distinct from true then raise exception '%',message; end if; end $$;
do $$
declare
  suffix text:=extensions.gen_random_uuid()::text;
  google text:='https://accounts.google.com';
  accounts jsonb:=jsonb_build_array(jsonb_build_object('issuer','https://accounts.google.com','subject','nowallet-'||suffix));
  w text:='0x'||substr(md5(extensions.gen_random_uuid()::text)||md5(extensions.gen_random_uuid()::text),1,40);
  w_other text:='0x'||substr(md5(extensions.gen_random_uuid()::text)||md5(extensions.gen_random_uuid()::text),1,40);
  email text:='nowallet-'||suffix||'@example.test';
  did text:='did:privy:nowallet-'||suffix;
  owner_a uuid; wallet_a uuid; owner_b uuid; wallet_b uuid; stamps integer; failure text;
begin
  -- 1. No wallet: the member row exists, no wallet row, no welcome stamp.
  select s.app_user_id,s.wallet_id into owner_a,wallet_a
    from public.sync_privy_identity_with_provider_accounts(did,email,91342,null,accounts) s;
  perform pg_temp.assert_that(owner_a is not null and wallet_a is null,'null wallet did not return a member without a wallet');
  perform pg_temp.assert_that((select count(*) from public.user_wallets where app_user_id=owner_a)=0,'a wallet row was written for a null address');
  perform pg_temp.assert_that((select count(*) from public.community_stamps where app_user_id=owner_a)=0,'a stamp was issued without a wallet');
  perform pg_temp.assert_that((select count(*) from public.live_privy_auth_owners where app_user_id=owner_a and privy_user_id=did)=1,'provider owner row missing');
  perform pg_temp.assert_that((select count(*) from public.live_privy_auth_accounts where app_user_id=owner_a)=1,'provider account row missing');
  perform pg_temp.assert_that((select status from public.app_users where id=owner_a)='active','member not active');

  -- 2. Same call again keeps the same member (no second row).
  select s.app_user_id into owner_b from public.sync_privy_identity_with_provider_accounts(did,email,91342,null,accounts) s;
  perform pg_temp.assert_that(owner_b=owner_a,'second null sync changed the member');

  -- 3. The same member with the wallet: it links, one welcome stamp.
  select s.app_user_id,s.wallet_id into owner_b,wallet_b from public.sync_privy_identity_with_provider_accounts(did,email,91342,w,accounts) s;
  perform pg_temp.assert_that(owner_b=owner_a and wallet_b is not null,'wallet did not attach to the same member');
  select count(*) into stamps from public.community_stamps where app_user_id=owner_a;
  perform pg_temp.assert_that(stamps=1,'welcome stamp count after linking is '||stamps);

  -- 4. Syncing again with the wallet, and a deferred sync after the wallet exists, keep one wallet and one stamp.
  perform public.sync_privy_identity_with_provider_accounts(did,email,91342,w,accounts);
  select s.wallet_id into wallet_a from public.sync_privy_identity_with_provider_accounts(did,email,91342,null,accounts) s;
  perform pg_temp.assert_that(wallet_a=wallet_b,'null sync of a member with a wallet did not report that wallet');
  perform pg_temp.assert_that((select count(*) from public.user_wallets where app_user_id=owner_a)=1,'wallet row count changed');
  perform pg_temp.assert_that((select count(*) from public.community_stamps where app_user_id=owner_a)=1,'welcome stamp count changed');

  -- 5. A different address for a member who has one still needs review; an address of another member is still refused.
  begin
    perform public.sync_privy_identity_with_provider_accounts(did,email,91342,w_other,accounts); failure:=null;
  exception when others then failure:=sqlerrm; end;
  perform pg_temp.assert_that(failure='wallet relink requires review','relink was not refused: '||coalesce(failure,'no error'));
  begin
    perform public.sync_privy_identity_with_provider_accounts('did:privy:other-'||suffix,'other-'||suffix||'@example.test',91342,w,
      jsonb_build_array(jsonb_build_object('issuer',google,'subject','other-'||suffix))); failure:=null;
  exception when others then failure:=sqlerrm; end;
  perform pg_temp.assert_that(failure='wallet already linked','taken address was not refused: '||coalesce(failure,'no error'));

  -- 6. A malformed (non-null) address and an empty one are still invalid.
  begin
    perform public.sync_privy_identity('did:privy:bad-'||suffix,'bad-'||suffix||'@example.test',91342,'0xnot-an-address'); failure:=null;
  exception when others then failure:=sqlerrm; end;
  perform pg_temp.assert_that(failure='invalid wallet','bad address was accepted: '||coalesce(failure,'no error'));
  begin
    perform public.sync_privy_identity('did:privy:empty-'||suffix,'empty-'||suffix||'@example.test',91342,''); failure:=null;
  exception when others then failure:=sqlerrm; end;
  perform pg_temp.assert_that(failure='invalid wallet','empty address was accepted: '||coalesce(failure,'no error'));

  -- 7. Another member's provider account is refused on the null path too.
  begin
    perform public.sync_privy_identity_with_provider_accounts('did:privy:thief-'||suffix,'thief-'||suffix||'@example.test',91342,null,accounts); failure:=null;
  exception when others then failure:=sqlerrm; end;
  perform pg_temp.assert_that(failure='VERIFIED_PROVIDER_OWNER_CONFLICT','provider owner conflict skipped: '||coalesce(failure,'no error'));

  -- 8. A disabled member is refused without a wallet too.
  update public.app_users set status='disabled' where id=owner_a;
  begin
    perform public.sync_privy_identity(did,email,91342,null); failure:=null;
  exception when others then failure:=sqlerrm; end;
  perform pg_temp.assert_that(failure is not null and failure<>'','disabled member synced without a wallet');
end;
$$;
rollback;
