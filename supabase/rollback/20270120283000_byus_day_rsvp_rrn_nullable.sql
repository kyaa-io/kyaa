-- Restores NOT NULL and the strict format check on byus_day_rsvps.resident_registration_number_encrypted.
-- Cleared (NULL) resident numbers cannot be restored, so this stops while any row is NULL.
begin;
set local lock_timeout = '5s';
do $rb$
begin
  if exists (select 1 from public.byus_day_rsvps where resident_registration_number_encrypted is null) then
    raise exception 'ROLLBACK_IMPOSSIBLE: cleared resident numbers cannot be restored; the column stays nullable';
  end if;
end $rb$;
alter table public.byus_day_rsvps drop constraint if exists byus_day_rsvps_resident_registration_number_encrypted_check;
alter table public.byus_day_rsvps add constraint byus_day_rsvps_resident_registration_number_encrypted_check
  check(resident_registration_number_encrypted ~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{18}$');
alter table public.byus_day_rsvps alter column resident_registration_number_encrypted set not null;
commit;
