-- Sitemap lastmod (IMPROVE-SEO-SITEMAP-LASTMOD-XDEFAULT-1224): when each published kyaa notice last changed, so the sitemap can
-- tell search engines which notice pages to fetch again. Additive read; no existing function or list JSON changes, and the web
-- lists notices without a date while this function is missing.
-- Order: either way. Rollback: drop the function.
begin;
set local lock_timeout = '5s';

-- [{"slug": "...", "updatedAt": "<timestamp>"}, ...] for published notices that have this language. The time is the later of
-- the notice row and its text in this language; views, likes and comments live in other tables and do not move it.
create function public.read_public_home_notice_modified(p_locale public.content_locale)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('slug', n.slug, 'updatedAt', greatest(n.updated_at, l.updated_at)) order by n.slug), '[]'::jsonb)
  from public.home_notices n
  join public.home_notice_localizations l on l.notice_id = n.id and l.locale = p_locale
  where n.publication_status = 'published' and n.archived_at is null
$$;

revoke all on function public.read_public_home_notice_modified(public.content_locale)
  from public, anon, authenticated, service_role;
grant execute on function public.read_public_home_notice_modified(public.content_locale) to service_role;

-- The function gets the owner of the existing reader of the same tables (home notice detail), which is then given the reads this
-- function adds. Tables that force row security also need a select policy for an owner without bypass.
do $access$
declare
  owner_role record; relation text;
  target constant text := 'public.read_public_home_notice_modified(public.content_locale)';
  model constant text := 'public.read_public_home_notice(public.content_locale,text)';
begin
  select r.oid, r.rolname::text rolname, r.rolsuper, r.rolbypassrls into strict owner_role
    from pg_catalog.pg_proc p join pg_catalog.pg_roles r on r.oid = p.proowner
   where p.oid = model::regprocedure;
  if owner_role.rolname in ('anon', 'authenticated', 'service_role') then raise exception 'Unsafe home notice function owner'; end if;
  execute format('alter function %s owner to %I', target, owner_role.rolname);
  if owner_role.rolsuper then return; end if;
  foreach relation in array array['home_notices', 'home_notice_localizations'] loop
    if not pg_catalog.has_table_privilege(owner_role.oid, ('public.' || relation)::regclass, 'select') then
      execute format('grant select on table public.%I to %I', relation, owner_role.rolname);
    end if;
    if not owner_role.rolbypassrls
       and exists (select 1 from pg_catalog.pg_class c where c.oid = ('public.' || relation)::regclass and c.relrowsecurity
                     and (c.relforcerowsecurity or c.relowner <> owner_role.oid))
       and not exists (select 1 from pg_catalog.pg_policy p where p.polrelid = ('public.' || relation)::regclass
                         and p.polpermissive and owner_role.oid = any (p.polroles) and p.polcmd in ('r'::"char", '*'::"char")) then
      execute format('create policy %I on public.%I for select to %I using (true)',
        'notice_modified_select_' || owner_role.rolname, relation, owner_role.rolname);
    end if;
  end loop;
end $access$;

notify pgrst, 'reload schema';
commit;
