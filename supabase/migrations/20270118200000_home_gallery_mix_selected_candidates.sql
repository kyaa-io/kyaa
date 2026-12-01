-- PERF-HOME-RANK-LOGIN-1201-R2: every home page load built the whole public photo list (DEV 2026-12-01: 962 photos, each
-- through the content access check) and only then kept the 21 the curators picked: 0.45 s of database time per page of the
-- mix, three pages at once on a two core database, while the same load's ranking read waits. The mix now asks for the
-- candidates of the picked ids only, so the checks run for those. Which photo is public does not change: the same
-- conditions decide, in the same function. The admin list still reads every candidate.
-- Rollback: supabase/rollback/20270118200000_home_gallery_mix_selected_candidates.sql.
begin;
set local lock_timeout = '5s';

do $patch$
declare p record; d text; old_owner name; caller_owner name;
  picked constant text := 'from public.home_gallery_curation s where s.home_selected and not s.hidden and not s.home_hidden';
begin
  select pg_get_userbyid(proowner) into old_owner from pg_proc
   where oid = 'public.home_media_photo_candidates(public.content_locale,boolean)'::regprocedure;
  d := pg_get_functiondef('public.home_media_photo_candidates(public.content_locale,boolean)'::regprocedure);
  -- Each guard names only the column the id is made of, so it is checked on that table's own row, before the cheaper-than-it
  -- access checks that cost a function call. A notice photo id is notice:position, the others are kind:post:asset.
  for p in select * from (values
    ($o$p_include_groups boolean)$o$,
     $n$p_include_groups boolean, p_only_selected boolean DEFAULT false)$n$),
    ($o$where n.publication_status = 'published' and n.archived_at is null and n.visibility = 'public'$o$,
     format($n$where n.publication_status = 'published' and n.archived_at is null and n.visibility = 'public'
            and (not p_only_selected or n.id::text in (select pg_catalog.split_part(s.photo_id, ':', 1) %s))$n$, picked)),
    ($o$where p.visibility = 'public' and p.deleted_at is null and p.hidden_at is null$o$,
     format($n$where p.visibility = 'public' and p.deleted_at is null and p.hidden_at is null
          and (not p_only_selected or a.id::text in (select pg_catalog.split_part(s.photo_id, ':', 3) %s))$n$, picked)),
    ($o$where p_include_groups and g.kind = 'fan' and g.listed and g.status = 'published'$o$,
     format($n$where p_include_groups and g.kind = 'fan' and g.listed and g.status = 'published'
          and (not p_only_selected or a.id::text in (select pg_catalog.split_part(s.photo_id, ':', 3) %s))$n$, picked))
  ) v(old_text, new_text) loop
    if (length(d) - length(replace(d, p.old_text, ''))) / length(p.old_text) <> 1 then
      raise exception 'HOME_GALLERY_SELECTED_ANCHOR: home_media_photo_candidates does not hold "%" exactly once', p.old_text;
    end if;
    d := replace(d, p.old_text, p.new_text);
  end loop;
  -- A new argument list is a new function: make it, drop the two argument one (the admin read's two argument call takes
  -- the default), and give it the same owner and the same closed grants.
  execute d;
  drop function public.home_media_photo_candidates(public.content_locale, boolean);
  revoke all on function public.home_media_photo_candidates(public.content_locale, boolean, boolean)
    from public, anon, authenticated, service_role;
  if old_owner <> current_user then
    execute format('alter function public.home_media_photo_candidates(public.content_locale, boolean, boolean) owner to %I', old_owner);
  end if;
  for caller_owner in select distinct pg_get_userbyid(proowner) from pg_proc
     where oid in ('public.read_home_gallery_mix(public.content_locale,boolean,integer,integer)'::regprocedure,
                   'public.admin_home_media_candidates(text,boolean)'::regprocedure) loop
    if caller_owner <> old_owner then
      execute format('grant execute on function public.home_media_photo_candidates(public.content_locale, boolean, boolean) to %I', caller_owner);
    end if;
  end loop;

  d := pg_get_functiondef('public.read_home_gallery_mix(public.content_locale,boolean,integer,integer)'::regprocedure);
  if (length(d) - length(replace(d, 'public.home_media_photo_candidates(p_locale,p_include_groups) u', '')))
       / length('public.home_media_photo_candidates(p_locale,p_include_groups) u') <> 1 then
    raise exception 'HOME_GALLERY_SELECTED_ANCHOR: read_home_gallery_mix does not read the candidates exactly once';
  end if;
  execute replace(d, 'public.home_media_photo_candidates(p_locale,p_include_groups) u',
                     'public.home_media_photo_candidates(p_locale,p_include_groups,true) u');
end
$patch$;

notify pgrst, 'reload schema';
commit;
