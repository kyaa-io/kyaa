-- Rollback of 20270117910000_ad_measurement_all_slots.sql.
-- ORDER: roll the web back first (it calls read_admin_ad_report and sends adSlot), then THIS file.
-- The looser fan_ad_properties and outbound contract stay: rows recorded after the migration would fail the old lists,
-- and the old web only writes values the looser rules also accept. Only the new function and the RPC key are removed.
begin;
set local lock_timeout = '5s';

do $patch$
declare
  signature regprocedure := 'public.record_product_event_v1(smallint,text,uuid,text,uuid,uuid,uuid,uuid,text,text,timestamptz,jsonb)'::regprocedure;
  definition text := pg_catalog.pg_get_functiondef(signature);
  anchor text := $a$p_properties - array['adId','advertiser','adSlot','destinationHost','campaign','placement','linkKind']$a$;
begin
  if position(anchor in definition) = 0 then raise exception 'AD_MEASUREMENT_RPC_SHAPE_CHANGED'; end if;
  execute replace(definition, anchor, $a$p_properties - array['adId','advertiser','destinationHost','campaign','placement','linkKind']$a$);
end
$patch$;

drop function public.read_admin_ad_report(uuid, uuid, date);
notify pgrst, 'reload schema';
commit;
