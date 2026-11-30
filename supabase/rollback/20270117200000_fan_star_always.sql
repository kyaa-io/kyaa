-- Revert 20270117200000: new fans get no automatic star again. Stars already made stay (the table is append-only), and so
-- does fan_reactions.backfilled_at with the filters that read it: dropping them would pay and count backfilled stars.
begin;
set local lock_timeout = '5s';
drop trigger if exists zzzz_fan_star on public.fan_passports;
drop trigger if exists zzzz_fan_star on public.live_reservations;
drop trigger if exists zzzz_fan_star on public.group_memberships;
drop trigger if exists zzzz_fan_star on public.fan_profile_public_fields;
drop function if exists public.fan_star_on_fan_entry();
drop function if exists public.ensure_fan_star(uuid,uuid);
notify pgrst, 'reload schema';
commit;
