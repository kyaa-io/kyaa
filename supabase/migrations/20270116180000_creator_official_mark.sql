-- A switch for the kyaa official mark alone (FB-1130-SMALL-HIDE-R2). `verification` (20270116070200) also decides the fan-made chip,
-- the home, gallery and shorts lists and 덕질 points; this column changes none of that. Every page keeps the mark until an admin
-- turns it off for that page. The app reads list_creators_without_official_mark() and leaves the mark off the card and the page head.
-- Rollback: supabase/rollback/20270116180000_creator_official_mark.sql.
begin;
set local lock_timeout = '5s';

alter table public.celebrities add column official_mark boolean not null default true;

create function public.list_creators_without_official_mark() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'slug',c.slug) order by c.slug),'[]'::jsonb)
    from public.celebrities c where c.official_mark=false and c.status='published' and c.archived_at is null
$$;

revoke all on function public.list_creators_without_official_mark() from public,anon,authenticated,service_role;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.list_creators_without_official_mark() to service_role;
  end if;
end $$;

commit;
