-- Visits that arrive from an AI answer (ChatGPT, Perplexity, Claude, Gemini, Copilot, ...) are counted as their own
-- acquisition channel "ai" instead of "referral". The app classifies them (acquisition-attribution.ts: referring host or
-- the utm_source the assistant adds); this migration only extends the same channel allowlist, in event ingestion and in
-- the acquisition report, the way 20270116030001 did for "community" and "kol". Counts only: no new column, no host kept.
-- It patches the definitions that are current at apply time, so it keeps earlier patches of the same functions
-- (20270117300000 added the chemi_result_next event to record_product_event_v1).
do $$
declare
  target regprocedure;
  definition text;
  original constant text := $channels$'direct','search','social','email','paid','referral','internal'$channels$;
begin
  foreach target in array array[
    'public.record_product_event_v1(smallint,text,uuid,text,uuid,uuid,uuid,uuid,text,text,timestamptz,jsonb)'::regprocedure,
    'public.read_admin_acquisition_analytics(uuid,uuid,integer)'::regprocedure
  ] loop
    definition := pg_get_functiondef(target);
    if strpos(definition, original) = 0 then
      raise exception 'Missing channel allowlist in %', target;
    end if;
    if strpos(definition, original || ',''ai''') = 0 then
      execute replace(definition, original, original || ',''ai''');
    end if;
  end loop;
end $$;
