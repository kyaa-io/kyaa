-- Rollback of 20270119900000: no statement_timeout for the PostgREST request roles and the two long functions.
begin;
set local lock_timeout = '5s';

do $roles$
declare previous text := current_user;
begin
  reset role;
  alter role service_role reset statement_timeout;
  alter role authenticated reset statement_timeout;
  alter role anon reset statement_timeout;
  execute format('set role %I', previous);
end
$roles$;

alter function public.chemi_complete_account_deletion(uuid, uuid) reset statement_timeout;
alter function public.ensure_home_rankings(timestamp with time zone) reset statement_timeout;

notify pgrst, 'reload schema';
commit;
