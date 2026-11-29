-- Rollback for 20270116170000_ai_referral_channel.sql.
-- Takes "ai" out of the channel allowlist again. Events already stored with channel "ai" stay in the ledger; the
-- acquisition report stops counting them and new "ai" page views are refused until the app is rolled back as well.
begin;
do $$
declare
  target regprocedure;
  definition text;
  extended constant text := $channels$'direct','search','social','email','paid','referral','internal','ai'$channels$;
  original constant text := $channels$'direct','search','social','email','paid','referral','internal'$channels$;
begin
  foreach target in array array[
    'public.record_product_event_v1(smallint,text,uuid,text,uuid,uuid,uuid,uuid,text,text,timestamptz,jsonb)'::regprocedure,
    'public.read_admin_acquisition_analytics(uuid,uuid,integer)'::regprocedure
  ] loop
    definition := pg_get_functiondef(target);
    if strpos(definition, extended) > 0 then
      execute replace(definition, extended, original);
    end if;
  end loop;
end $$;
commit;
