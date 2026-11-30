-- Numbered board pages need the number of rows and a way to open page N directly; the board reads only
-- hand out "the next page". These two read-only functions return both: the total of the rows the viewer
-- can see, and the row just before the requested offset, which the existing reads take as their cursor.
-- The existing read functions are unchanged. Rows and order must stay the same as theirs:
--   creator board: read_unified_creator_feed (both the plain and the p_search form)
--   group board:   the 'posts' branch of groups_content_dispatch
begin;
set local lock_timeout='5s';

create function public.read_creator_feed_position(
  p_app_user_id uuid,
  p_slug text,
  p_source text,
  p_news text,
  p_search text,
  p_offset integer,
  p_locale public.content_locale
) returns jsonb language sql stable security definer set search_path='' as $$
  with creator as (
    select c.id
    from public.celebrities c
    join public.celebrity_localizations l on l.celebrity_id=c.id and l.locale=p_locale
    where c.slug=p_slug and c.status='published' and c.archived_at is null
      and p_source in ('all','official','fans')
      and (p_news is null or p_news in ('notice','artist_post','chzzk'))
  ), visible as materialized (
    select case when n.post_type='notice' then 1 else 0 end pin_rank,
      n.display_published_at occurred_at,'notice'::text item_kind,n.id
    from public.celebrity_notices n
    join creator c on c.id=n.celebrity_id
    join public.celebrity_notice_localizations l on l.notice_id=n.id and l.locale=p_locale
    where p_source in ('all','official')
      and (p_news is null or p_news=n.post_type)
      and public.fan_web_content_target(p_app_user_id,'notice',n.id,p_locale) is not null
      -- CASE keeps the search text work off the unfiltered board.
      and case when coalesce(p_search,'')='' then true
        else strpos(lower(l.title), lower(p_search)) > 0
          or strpos(lower(jsonb_path_query_array(l.body_json, '$.**.text')::text), lower(p_search)) > 0
      end
    union all
    select 0,p.created_at,'fan_post',p.id
    from public.fan_posts p join creator c on c.id=p.celebrity_id
    where p_source in ('all','fans')
      and public.fan_web_content_target(p_app_user_id,'fan_post',p.id,p_locale) is not null
      and case when coalesce(p_search,'')='' then true
        else strpos(lower(public.fan_web_post_json(p_app_user_id,p.id,p_locale)->>'body'), lower(p_search)) > 0
      end
    union all
    select 0,m.created_at,'cheer',m.id
    from public.fan_lounge_messages m
    join creator c on c.id=m.celebrity_id
    where p_source in ('all','fans') and m.reply_to_id is null
      and public.fan_web_content_target(p_app_user_id,'cheer',m.id,p_locale) is not null
      and (coalesce(p_search,'')='' or strpos(lower(m.body), lower(p_search)) > 0)
  ), numbered as (
    select *, row_number() over (order by pin_rank desc,occurred_at desc,item_kind desc,id desc) position
    from visible
  )
  select jsonb_build_object(
    'total',(select count(*) from visible),
    'before',(select jsonb_build_object('rank',pin_rank,'at',occurred_at,'kind',item_kind,'id',id)
      from numbered where position=p_offset)
  ) from creator;
$$;

create function public.read_group_post_position(
  p_actor uuid,
  p_page_id uuid,
  p_search text,
  p_category text,
  p_sort text,
  p_offset integer
) returns jsonb language sql stable security definer set search_path='' as $$
  with selected as materialized (
    select p.id,p.created_at,p.category,
      (select count(*) from public.group_post_reactions where post_id=p.id) likes
    from public.group_posts p
    where p.page_id=p_page_id and public.group_post_visible(p_actor,p.id)
      and (coalesce(p_search,'')='' or p.title ilike '%'||p_search||'%')
      and (coalesce(p_category,'all')='all' or p.category=p_category)
  ), numbered as (
    select id, row_number() over (
      order by (category='notice') desc,case when p_sort='popular' then likes end desc nulls last,created_at desc,id
    ) position
    from selected
  )
  select jsonb_build_object(
    'total',(select count(*) from selected),
    'cursor',(select id from numbered where position=p_offset)
  );
$$;

revoke all on function public.read_creator_feed_position(uuid,text,text,text,text,integer,public.content_locale)
  from public,anon,authenticated,service_role;
grant execute on function public.read_creator_feed_position(uuid,text,text,text,text,integer,public.content_locale)
  to service_role;
revoke all on function public.read_group_post_position(uuid,uuid,text,text,text,integer)
  from public,anon,authenticated,service_role;
grant execute on function public.read_group_post_position(uuid,uuid,text,text,text,integer)
  to service_role;

notify pgrst, 'reload schema';
commit;
