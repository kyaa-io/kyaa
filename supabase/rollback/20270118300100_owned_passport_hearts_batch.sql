-- Rollback of 20270118300100. Roll the app back first; a newer app only loses passport.hearts without this function.
begin;
set local lock_timeout = '5s';
drop function if exists public.read_owned_passport_hearts(uuid);
notify pgrst, 'reload schema';
commit;
