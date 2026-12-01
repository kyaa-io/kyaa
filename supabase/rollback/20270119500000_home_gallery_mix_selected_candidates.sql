-- Rollback of 20270119500000: the home gallery mix reads every candidate again, through the two argument function.
begin;
set local lock_timeout = '5s';

do $patch$
declare d text; old_owner name; caller_owner name; line text;
  picked constant text := 'from public.home_gallery_curation s where s.home_selected and not s.hidden and not s.home_hidden';
begin
  d := pg_get_functiondef('public.read_home_gallery_mix(public.content_locale,boolean,integer,integer)'::regprocedure);
  execute replace(d, 'public.home_media_photo_candidates(p_locale,p_include_groups,true) u',
                     'public.home_media_photo_candidates(p_locale,p_include_groups) u');

  select pg_get_userbyid(proowner) into old_owner from pg_proc
   where oid = 'public.home_media_photo_candidates(public.content_locale,boolean,boolean)'::regprocedure;
  d := pg_get_functiondef('public.home_media_photo_candidates(public.content_locale,boolean,boolean)'::regprocedure);
  d := regexp_replace(d, 'p_include_groups boolean, p_only_selected boolean DEFAULT false\)', 'p_include_groups boolean)');
  foreach line in array array[
    format(E'\n            and (not p_only_selected or n.id::text in (select pg_catalog.split_part(s.photo_id, '':'', 1) %s))', picked),
    format(E'\n          and (not p_only_selected or a.id::text in (select pg_catalog.split_part(s.photo_id, '':'', 3) %s))', picked)
  ] loop
    d := replace(d, line, '');
  end loop;
  if strpos(d, 'p_only_selected') > 0 then raise exception 'HOME_GALLERY_SELECTED_ROLLBACK: the guards were not all removed'; end if;
  execute d;
  drop function public.home_media_photo_candidates(public.content_locale, boolean, boolean);
  revoke all on function public.home_media_photo_candidates(public.content_locale, boolean)
    from public, anon, authenticated, service_role;
  if old_owner <> current_user then
    execute format('alter function public.home_media_photo_candidates(public.content_locale, boolean) owner to %I', old_owner);
  end if;
  for caller_owner in select distinct pg_get_userbyid(proowner) from pg_proc
     where oid in ('public.read_home_gallery_mix(public.content_locale,boolean,integer,integer)'::regprocedure,
                   'public.admin_home_media_candidates(text,boolean)'::regprocedure) loop
    if caller_owner <> old_owner then
      execute format('grant execute on function public.home_media_photo_candidates(public.content_locale, boolean) to %I', caller_owner);
    end if;
  end loop;
end
$patch$;

notify pgrst, 'reload schema';
commit;
