-- Post list thumbnails (FB-1129-LIST-THUMBS): the first photo or video of a post, for the rows of the home notice lists,
-- the home Hot board and post search. Both functions are additive reads; the list JSON of the existing functions is unchanged,
-- and the web shows the same lists without thumbnails when these functions are missing.
-- Only public posts are answered, because a list thumbnail is a plain <img> that carries no sign-in. The media routes
-- authorize every file read again.
-- Order: either way. Rollback: drop the two functions.
begin;
set local lock_timeout = '5s';

-- {"<notice id>": [media node, ...]} for published kyaa notices; nodes keep document order. A notice without media is absent.
create function public.read_public_home_notice_media(p_locale public.content_locale, p_ids uuid[])
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(x.id, x.media), '{}'::jsonb)
  from (
    select n.id, jsonb_path_query_array(l.body_json,
      'strict $.** ? (@.type == "image" || @.type == "video" || @.type == "noticeMedia" || @.type == "externalVideo")') media
    from public.home_notices n
    join public.home_notice_localizations l on l.notice_id = n.id and l.locale = p_locale
    where cardinality(p_ids) <= 20 and n.id = any (p_ids)
      and n.publication_status = 'published' and n.archived_at is null
  ) x
  where jsonb_array_length(x.media) > 0
$$;

-- Keys 'fan:<id>', 'group:<id>', 'notice:<id>'. fan: {"image": asset id} or {"video": media id}; group: {"media": media id};
-- notice (creator page notice): {"nodes": [media node, ...]}. A post without media, or one the reader may not see, is absent.
create function public.read_public_post_media(
  p_actor uuid, p_fan_ids uuid[], p_group_ids uuid[], p_notice_ids uuid[], p_locale public.content_locale default 'ko'
) returns jsonb language sql stable security definer set search_path = '' as $$
  with fan as (
    select p.id, public.fan_web_post_json(p_actor, p.id, p_locale) post
    from public.fan_posts p
    where cardinality(p_fan_ids) <= 50 and p.id = any (p_fan_ids)
      and p.visibility = 'public' and p.deleted_at is null and p.hidden_at is null
  ), media as (
    select 'fan:' || f.id key,
      case when f.post->'assets'->0->>'id' is not null then jsonb_build_object('image', f.post->'assets'->0->>'id')
           when f.post->'video'->>'id' is not null then jsonb_build_object('video', f.post->'video'->>'id') end value
    from fan f
    union all
    select 'group:' || p.id,
      (select jsonb_build_object('media', a.id)
         from public.mobile_media_assets a
        where a.attached_type = 'group_post' and a.attached_id = p.id and a.state = 'ready'
          and a.storage_deleted_at is null and a.cleanup_requested_at is null
          and (a.kind = 'image' or (a.kind = 'video' and a.thumbnail_path is not null))
        order by a.position, a.id limit 1)
    from public.group_posts p
    join public.group_pages g on g.id = p.page_id
    where cardinality(p_group_ids) <= 50 and p.id = any (p_group_ids)
      and p.visibility = 'public' and p.removed_at is null and g.status = 'published'
      and public.group_scope_visible(p_actor, g.id)
    union all
    select 'notice:' || n.id,
      nullif(jsonb_build_object('nodes', jsonb_path_query_array(l.body_json,
        'strict $.** ? (@.type == "image" || @.type == "video" || @.type == "noticeMedia" || @.type == "externalVideo")')),
        '{"nodes": []}'::jsonb)
    from public.celebrity_notices n
    join public.celebrities c on c.id = n.celebrity_id
    join public.celebrity_notice_localizations l on l.notice_id = n.id and l.locale = p_locale
    where cardinality(p_notice_ids) <= 50 and n.id = any (p_notice_ids)
      and n.publication_status = 'published' and n.archived_at is null and n.visibility = 'public'
      and c.status = 'published' and c.archived_at is null
  )
  select coalesce(jsonb_object_agg(m.key, m.value), '{}'::jsonb) from media m where m.value is not null
$$;

revoke all on function public.read_public_home_notice_media(public.content_locale, uuid[]),
  public.read_public_post_media(uuid, uuid[], uuid[], uuid[], public.content_locale)
  from public, anon, authenticated, service_role;
grant execute on function public.read_public_home_notice_media(public.content_locale, uuid[]),
  public.read_public_post_media(uuid, uuid[], uuid[], uuid[], public.content_locale)
  to service_role;

-- Each function gets the owner of the existing reader of the same tables (home notice detail, post search), then that owner
-- is given the reads this function adds. Tables that force row security also need a select policy for an owner without bypass.
do $access$
declare
  target record; owner_role record; relation text; helper text;
begin
  for target in
    select * from (values
      ('public.read_public_home_notice_media(public.content_locale,uuid[])',
       'public.read_public_home_notice(public.content_locale,text)',
       array['home_notices','home_notice_localizations'], array[]::text[]),
      ('public.read_public_post_media(uuid,uuid[],uuid[],uuid[],public.content_locale)',
       'public.search_public_posts(uuid,text,public.content_locale)',
       array['fan_posts','group_posts','group_pages','mobile_media_assets','celebrities','celebrity_notices','celebrity_notice_localizations'],
       array['public.fan_web_post_json(uuid,uuid,public.content_locale)','public.group_scope_visible(uuid,uuid)'])
    ) t(fn, model, tables, helpers)
  loop
    select r.oid, r.rolname::text rolname, r.rolsuper, r.rolbypassrls into strict owner_role
      from pg_catalog.pg_proc p join pg_catalog.pg_roles r on r.oid = p.proowner
     where p.oid = target.model::regprocedure;
    if owner_role.rolname in ('anon', 'authenticated', 'service_role') then raise exception 'Unsafe post media function owner'; end if;
    execute format('alter function %s owner to %I', target.fn, owner_role.rolname);
    continue when owner_role.rolsuper;
    foreach relation in array target.tables loop
      if not pg_catalog.has_table_privilege(owner_role.oid, ('public.' || relation)::regclass, 'select') then
        execute format('grant select on table public.%I to %I', relation, owner_role.rolname);
      end if;
      if not owner_role.rolbypassrls
         and exists (select 1 from pg_catalog.pg_class c where c.oid = ('public.' || relation)::regclass and c.relrowsecurity
                       and (c.relforcerowsecurity or c.relowner <> owner_role.oid))
         and not exists (select 1 from pg_catalog.pg_policy p where p.polrelid = ('public.' || relation)::regclass
                           and p.polpermissive and owner_role.oid = any (p.polroles) and p.polcmd in ('r'::"char", '*'::"char")) then
        execute format('create policy %I on public.%I for select to %I using (true)',
          'post_media_select_' || owner_role.rolname, relation, owner_role.rolname);
      end if;
    end loop;
    foreach helper in array target.helpers loop
      if not pg_catalog.has_function_privilege(owner_role.oid, helper::regprocedure, 'execute') then
        execute format('grant execute on function %s to %I', helper::regprocedure, owner_role.rolname);
      end if;
    end loop;
  end loop;
end $access$;

notify pgrst, 'reload schema';
commit;
