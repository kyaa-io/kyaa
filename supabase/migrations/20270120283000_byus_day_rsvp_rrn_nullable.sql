-- The consent form promises the resident registration number is destroyed once entry procedures finish.
-- Allow the encrypted value to be cleared; the clearing UPDATE itself runs as a separate, supervised data step.
alter table public.byus_day_rsvps alter column resident_registration_number_encrypted drop not null;
alter table public.byus_day_rsvps drop constraint if exists byus_day_rsvps_resident_registration_number_encrypted_check;
alter table public.byus_day_rsvps add constraint byus_day_rsvps_resident_registration_number_encrypted_check
  check(resident_registration_number_encrypted is null or resident_registration_number_encrypted ~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{18}$');
