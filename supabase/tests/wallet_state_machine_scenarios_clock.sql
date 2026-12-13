-- Substituted clock for the boundary scenarios of wallet_state_machine_scenarios.sh (WALLET-STATE-MACHINE-AUDIT-R2-1213).
-- A test cannot move the server clock, and the game functions read it themselves (now(), clock_timestamp(), dukjil_kst_date()).
-- So the real definitions are read from the catalog, now() / clock_timestamp() are replaced by the session setting wk.now,
-- and every call to a sibling in the list goes to its copy in schema wk. Nothing else in the body is touched.
-- Disposable clean-chain DB only.
do $$ begin if current_database()<>'byus_clean' or inet_server_addr() is not null then raise exception 'Disposable Unixsocket byus_clean required'; end if; end $$;
drop schema if exists wk cascade;
create schema wk;
create function wk.fake_now() returns timestamptz language sql stable set search_path = '' as $$ select pg_catalog.current_setting('wk.now')::timestamptz $$;
create function wk.fake_clock() returns timestamptz language sql stable set search_path = '' as $$ select pg_catalog.current_setting('wk.now')::timestamptz $$;
do $$
declare
  names text[] := array['dukjil_kst_date','chemi_issue_play','chemi_run_finish','chemi_run_ranking','chemi_run_lobby',
    'chemi_match_finish','chemi_match_finish_stages','chemi_match_ranking','chemi_cancel_play'];
  n text; g text; def text; copied integer := 0;
begin
  foreach n in array names loop
    for def in select pg_get_functiondef(p.oid) from pg_proc p where p.pronamespace='public'::regnamespace and p.proname=n loop
      def := replace(def,'now()','wk.fake_now()');
      def := replace(def,'clock_timestamp()','wk.fake_clock()');
      foreach g in array names loop def := replace(def,'public.'||g||'(','wk.'||g||'('); end loop;
      execute def;
      copied := copied + 1;
    end loop;
  end loop;
  if copied <> array_length(names,1) then raise exception 'expected one definition per name, copied % of %', copied, array_length(names,1); end if;
end $$;
