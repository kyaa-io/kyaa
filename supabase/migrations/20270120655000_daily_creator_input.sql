-- 일상: the creator checks, corrects and adds the items of their own posts (DAILY-CREATOR-INPUT-IMPL-0101).
-- No new table. "Own" is the account an admin bound to the creator's group page (group_artist_bindings), the artist half of
-- notice_official_author_allowed; channel operators are not the creator. One item is written at a time, never the whole list.
begin;
set local lock_timeout='5s';

create function public.daily_creator_self(p_app_user_id uuid, p_celebrity_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (select 1 from public.group_artist_bindings b
    join public.group_pages gp on gp.id = b.page_id
    join public.app_users u on u.id = b.app_user_id and u.status = 'active'
    where b.app_user_id = p_app_user_id and gp.celebrity_id = p_celebrity_id)
$$;
revoke all on function public.daily_creator_self(uuid, uuid) from public, anon, authenticated, service_role;

-- What the creator sees of one item: the reader's fields, whether it shows, and when it last changed. Never the evidence note.
create function public.my_daily_item_json(i public.notice_items)
returns jsonb language sql immutable set search_path='' as $$
  select public.notice_item_json(i, false) || jsonb_build_object('isPublic', i.is_public, 'updatedAt', i.updated_at)
$$;
revoke all on function public.my_daily_item_json(public.notice_items) from public, anon, authenticated, service_role;

-- The line on 일상 and the list under it come from this one read. A post is 'pending' while a public item is still the AI's,
-- 'empty' with no public item, 'done' when every public item is the creator's. `creator` is null for any other account.
create function public.read_my_daily_posts(p_app_user_id uuid, p_locale public.content_locale default 'ko')
returns jsonb language sql stable security definer set search_path='' as $$
  with own as materialized (
    select c.id, c.slug, coalesce(cl.name, c.slug) as name, c.image_url as image from public.celebrities c
    left join public.celebrity_localizations cl on cl.celebrity_id = c.id and cl.locale = p_locale
    where c.status = 'published' and c.archived_at is null and public.daily_creator_self(p_app_user_id, c.id)
  ), posts as materialized (
    select n.id, n.slug, o.slug as celebrity_slug, n.display_published_at, l.title, l.body_json,
      case when count(i.id) = 0 then 'empty' when bool_or(i.source_kind = 'ai') then 'pending' else 'done' end as state
    from own o
    join public.celebrity_notices n on n.celebrity_id = o.id and n.post_type = 'artist_post'
      and n.publication_status = 'published' and n.archived_at is null
    join public.celebrity_notice_localizations l on l.notice_id = n.id and l.locale = p_locale
    left join public.notice_items i on i.notice_id = n.id and i.is_public
    group by n.id, o.slug, l.title, l.body_json
  ), shown as (
    -- The newest 100 of each group; the counts are over all of them.
    select * from (select p.*, row_number() over (partition by state order by display_published_at desc, id desc) as place from posts p) ranked
    where place <= 100
  )
  select jsonb_build_object('creator', (select jsonb_build_object('slug', slug, 'name', name, 'image', image) from own order by slug limit 1))
    || case when not exists (select 1 from own) then '{}'::jsonb else jsonb_build_object(
      'counts', (select jsonb_build_object('pending', count(*) filter (where state = 'pending'),
        'empty', count(*) filter (where state = 'empty'), 'done', count(*) filter (where state = 'done')) from posts),
      'posts', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'slug', s.slug, 'celebritySlug', s.celebrity_slug,
          'publishedAt', s.display_published_at, 'title', s.title, 'body', s.body_json, 'state', s.state,
          'picture', public.daily_post_picture(s.body_json),
          'items', (select coalesce(jsonb_agg(public.my_daily_item_json(i) order by i.sort_order, i.created_at), '[]'::jsonb)
            from public.notice_items i where i.notice_id = s.id and i.is_public))
        order by s.display_published_at desc, s.id desc) from shown s), '[]'::jsonb)) end
$$;

-- The latest value of one own item, read again after a save conflict. null: gone, hidden or not theirs.
create function public.read_my_daily_item(p_app_user_id uuid, p_item_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select public.my_daily_item_json(i) from public.notice_items i
  join public.celebrity_notices n on n.id = i.notice_id and n.post_type = 'artist_post'
    and n.publication_status = 'published' and n.archived_at is null
  where i.id = p_item_id and i.is_public and public.daily_creator_self(p_app_user_id, n.celebrity_id)
$$;

-- Add, confirm, correct, take down or restore one item. `p_item` holds only the fields of the form that sent it: a key that is
-- not there keeps the stored value. A brand and a shop address belong to a product: they are emptied when the stored row stops
-- being a product, judged by the row as it is stored at that moment and not by what the form read. On a row that is a place and
-- stays one they are not this form's to write, so what an operator entered there stays whatever was sent. A product keeps no
-- area, address or hours. The evidence note is written here and nowhere else; `comment` is the public note.
-- The screen names every change it asks for (`p_request_id`, kept as the revision's correlation id). A change goes through only on
-- the version the screen read (`p_updated_at`) or on one written by a request of its own that got no answer (`p_prior`); the same
-- request sent again gets the row it already wrote. What the row looks like now is never taken for proof of who changed it.
create function public.write_my_daily_item(p_app_user_id uuid, p_action text, p_notice_id uuid, p_item_id uuid,
  p_updated_at timestamptz, p_item jsonb, p_request_id uuid, p_prior uuid[] default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_notice uuid := p_notice_id;
  v_celebrity uuid;
  v_old public.notice_items;
  v_new public.notice_items;
  v_before jsonb;
  v_after jsonb;
  v_note text := '본인 계정 확인 ' || to_char(clock_timestamp() at time zone 'Asia/Seoul', 'YYYY-MM-DD');
  v_changed boolean;
  v_moved boolean;
  v_photo record;
  v_action text := p_action;
  v_writer uuid;
begin
  perform public.fan_web_lock_active_user(p_app_user_id);
  if p_request_id is null or p_action not in ('add', 'confirm', 'edit', 'hide', 'undo') then raise exception 'DAILY_MINE_INVALID' using errcode = '22023'; end if;
  if p_action <> 'add' then select notice_id into v_notice from public.notice_items where id = p_item_id; end if;
  select celebrity_id into v_celebrity from public.celebrity_notices
    where id = v_notice and post_type = 'artist_post' and publication_status = 'published' and archived_at is null for update;
  if not found then raise exception 'DAILY_MINE_NOT_FOUND' using errcode = 'P0002'; end if;
  if not public.daily_creator_self(p_app_user_id, v_celebrity) then raise exception 'DAILY_MINE_FORBIDDEN' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(public.notice_item_json(i, true) order by i.sort_order, i.created_at), '[]'::jsonb) into v_before
    from public.notice_items i where i.notice_id = v_notice;

  if p_action = 'add' then
    if p_item_id is null then raise exception 'DAILY_MINE_INVALID' using errcode = '22023'; end if;
    select * into v_old from public.notice_items where id = p_item_id for update;
    -- The form names the new row, so a save sent again finds what an earlier one wrote and corrects it like any other edit.
    if found and v_old.notice_id <> v_notice then raise exception 'DAILY_MINE_STALE' using errcode = 'P0001'; end if;
    if found then v_action := 'edit'; end if;
  else
    select * into v_old from public.notice_items where id = p_item_id and notice_id = v_notice for update;
    if not found then raise exception 'DAILY_MINE_NOT_FOUND' using errcode = 'P0002'; end if;
  end if;

  if v_action = 'add' then
    if jsonb_array_length(v_before) >= 30 then raise exception 'DAILY_MINE_FULL' using errcode = 'P0001'; end if;
    -- A photo comes only with a value picked from the search, and only while it still names that same product.
    select i.image_url, i.image_source_url into v_photo from public.notice_items i
      where i.is_public and i.image_url = p_item->>'imageUrl' and i.category = p_item->>'category'
        and i.name = btrim(p_item->>'name') and i.brand is not distinct from nullif(btrim(p_item->>'brand'), '')
      limit 1;
    insert into public.notice_items(id, notice_id, source_kind, category, brand, name, link_url, comment, region, address, hours,
      image_url, image_source_url, is_public, is_ad, sort_order, creator_confirmed_at, creator_confirmed_note, updated_by_kind, updated_by_app_user_id)
    values (p_item_id, v_notice, 'creator', p_item->>'category',
      case when p_item->>'category' <> 'place' then nullif(btrim(p_item->>'brand'), '') end, btrim(p_item->>'name'),
      case when p_item->>'category' <> 'place' then nullif(btrim(p_item->>'linkUrl'), '') end, nullif(btrim(p_item->>'comment'), ''),
      case when p_item->>'category' = 'place' then nullif(btrim(p_item->>'region'), '') end,
      case when p_item->>'category' = 'place' then nullif(btrim(p_item->>'address'), '') end,
      case when p_item->>'category' = 'place' then nullif(btrim(p_item->>'hours'), '') end, v_photo.image_url, v_photo.image_source_url,
      true, coalesce((p_item->>'isAd')::boolean, false),
      (select coalesce(least(max(sort_order) + 1, 999), 0) from public.notice_items where notice_id = v_notice),
      clock_timestamp(), v_note, 'creator', p_app_user_id)
    returning * into v_new;
  else
    -- The request of this account that wrote the version stored now: the revision in which the row came to this time. null when
    -- anyone else wrote it.
    select r.correlation_id into v_writer from public.notice_item_revisions r
      where r.notice_id = v_notice and r.changed_by_kind = 'creator' and r.changed_by_app_user_id = p_app_user_id
        and exists (select 1 from jsonb_array_elements(r.after_items) a
          where a.value->>'id' = p_item_id::text and (a.value->>'updatedAt')::timestamptz = v_old.updated_at)
        and not exists (select 1 from jsonb_array_elements(r.before_items) b
          where b.value->>'id' = p_item_id::text and (b.value->>'updatedAt')::timestamptz = v_old.updated_at)
      order by r.id desc limit 1;
    -- Sent again after a lost answer: this request already wrote the row, and a hide must still hand back the row its undo names.
    if v_writer = p_request_id then return public.my_daily_item_json(v_old); end if;
    if v_old.updated_at is distinct from p_updated_at and not coalesce(v_writer = any(p_prior), false) then
      raise exception 'DAILY_MINE_STALE' using errcode = 'P0001';
    end if;
    if v_action <> 'undo' and not v_old.is_public then raise exception 'DAILY_MINE_NOT_FOUND' using errcode = 'P0002'; end if;
    if v_action = 'confirm' then
      -- A note someone else wrote would be shown as the creator's; they read it in the edit form first.
      if v_old.source_kind = 'ai' and v_old.comment is not null then raise exception 'DAILY_MINE_NOTE_UNREAD' using errcode = '22023'; end if;
      update public.notice_items set source_kind = 'creator', creator_confirmed_at = clock_timestamp(), creator_confirmed_note = v_note,
        updated_by_kind = 'creator', updated_by_app_user_id = p_app_user_id, updated_by_admin_allowlist_id = null, updated_at = clock_timestamp()
        where id = p_item_id returning * into v_new;
    elsif v_action = 'hide' then
      update public.notice_items set is_public = false,
        updated_by_kind = 'creator', updated_by_app_user_id = p_app_user_id, updated_by_admin_allowlist_id = null, updated_at = clock_timestamp()
        where id = p_item_id returning * into v_new;
    elsif v_action = 'undo' then
      -- Only straight back from this creator's own 'hide': the newest revision that changed the row.
      if not coalesce((
        select r.changed_by_kind = 'creator' and (b.value->>'isPublic')::boolean and not (a.value->>'isPublic')::boolean
        from public.notice_item_revisions r
        cross join lateral (select value from jsonb_array_elements(r.before_items) where value->>'id' = p_item_id::text) b
        cross join lateral (select value from jsonb_array_elements(r.after_items) where value->>'id' = p_item_id::text) a
        where r.notice_id = v_notice and b.value is distinct from a.value
        order by r.id desc limit 1), false) then
        raise exception 'DAILY_MINE_STALE' using errcode = 'P0001';
      end if;
      update public.notice_items set is_public = true,
        updated_by_kind = 'creator', updated_by_app_user_id = p_app_user_id, updated_by_admin_allowlist_id = null, updated_at = clock_timestamp()
        where id = p_item_id returning * into v_new;
    else
      v_new := v_old;
      v_new.category := p_item->>'category';
      v_new.name := btrim(p_item->>'name');
      if p_item ? 'brand' then v_new.brand := nullif(btrim(p_item->>'brand'), ''); end if;
      if p_item ? 'linkUrl' then v_new.link_url := nullif(btrim(p_item->>'linkUrl'), ''); end if;
      if p_item ? 'comment' then v_new.comment := nullif(btrim(p_item->>'comment'), ''); end if;
      if p_item ? 'region' then v_new.region := nullif(btrim(p_item->>'region'), ''); end if;
      if p_item ? 'address' then v_new.address := nullif(btrim(p_item->>'address'), ''); end if;
      if p_item ? 'hours' then v_new.hours := nullif(btrim(p_item->>'hours'), ''); end if;
      if p_item ? 'isAd' then v_new.is_ad := coalesce((p_item->>'isAd')::boolean, false); end if;
      -- A product that becomes a place loses the product's fields, whatever the form sent: the row may be a product only since
      -- an earlier save of this form that got no answer. A place that stays a place keeps the two as they are stored.
      if v_new.category = 'place' and v_old.category <> 'place' then v_new.brand := null; v_new.link_url := null;
      elsif v_new.category = 'place' then v_new.brand := v_old.brand; v_new.link_url := v_old.link_url;
      end if;
      -- The photo and the price were found for the old product; the pin was found for the old place.
      v_changed := row(v_new.category, v_new.brand, v_new.name) is distinct from row(v_old.category, v_old.brand, v_old.name);
      if v_changed then v_new.image_url := null; v_new.image_source_url := null; v_new.price_band := null; end if;
      v_moved := row(v_new.name, v_new.address) is distinct from row(v_old.name, v_old.address);
      if v_new.category <> 'place' then
        v_new.region := null; v_new.address := null; v_new.hours := null; v_new.access_note := null; v_new.lat := null; v_new.lng := null;
      elsif v_moved then v_new.lat := null; v_new.lng := null; v_new.access_note := null;
      end if;
      update public.notice_items set category = v_new.category, brand = v_new.brand, name = v_new.name, price_band = v_new.price_band,
        link_url = v_new.link_url, comment = v_new.comment, region = v_new.region, address = v_new.address, hours = v_new.hours,
        access_note = v_new.access_note, lat = v_new.lat, lng = v_new.lng, image_url = v_new.image_url, image_source_url = v_new.image_source_url,
        is_ad = v_new.is_ad, source_kind = 'creator', creator_confirmed_at = clock_timestamp(), creator_confirmed_note = v_note,
        updated_by_kind = 'creator', updated_by_app_user_id = p_app_user_id, updated_by_admin_allowlist_id = null, updated_at = clock_timestamp()
        where id = p_item_id returning * into v_new;
    end if;
  end if;

  select coalesce(jsonb_agg(public.notice_item_json(i, true) order by i.sort_order, i.created_at), '[]'::jsonb) into v_after
    from public.notice_items i where i.notice_id = v_notice;
  insert into public.notice_item_revisions(notice_id, changed_by_kind, changed_by_app_user_id, correlation_id, before_items, after_items)
    values (v_notice, 'creator', p_app_user_id, p_request_id, v_before, v_after);
  insert into public.audit_logs(actor_app_user_id, action, entity_type, entity_id, correlation_id, before_after_summary)
    values (p_app_user_id, 'notice.item.creator.' || v_action, 'celebrity_notice', v_notice::text, p_request_id,
      jsonb_build_object('itemId', v_new.id));
  return public.my_daily_item_json(v_new);
end $$;

-- 'Find by name' for the add form: what is already public on a public post, five at most. Only the values the form fills in —
-- no note, ad mark, source or post of the creator it came from.
create function public.search_my_daily_items(p_app_user_id uuid, p_category text, p_q text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not exists (select 1 from public.group_artist_bindings b join public.group_pages gp on gp.id = b.page_id
    where b.app_user_id = p_app_user_id and public.daily_creator_self(p_app_user_id, gp.celebrity_id)) then
    raise exception 'DAILY_MINE_FORBIDDEN' using errcode = '42501';
  end if;
  return jsonb_build_object('items', coalesce((select jsonb_agg(found.value order by found.name) from (
    select name, jsonb_build_object('name', name, 'brand', brand, 'region', region, 'address', address, 'hours', hours,
      'linkUrl', link_url, 'imageUrl', image_url) as value
    from (select distinct on (lower(i.name), lower(coalesce(i.brand, ''))) i.name, i.brand, i.region, i.address, i.hours, i.link_url, i.image_url
      from public.notice_items i
      join public.celebrity_notices n on n.id = i.notice_id and n.publication_status = 'published' and n.archived_at is null and n.visibility = 'public'
      join public.celebrities c on c.id = n.celebrity_id and c.status = 'published' and c.archived_at is null
      where i.is_public and i.category = p_category
        and (position(lower(btrim(p_q)) in lower(i.name)) > 0 or position(lower(btrim(p_q)) in lower(coalesce(i.brand, ''))) > 0)
      order by lower(i.name), lower(coalesce(i.brand, '')), i.updated_at desc) newest
    order by name limit 5) found), '[]'::jsonb));
end $$;

-- The admin editor's save compares what it read, so it cannot write over a row the creator just changed.
drop function public.save_notice_items(uuid, uuid, uuid, uuid, uuid, jsonb, boolean);

create function public.save_notice_items(p_actor_app_user_id uuid, p_actor_admin_allowlist_id uuid, p_correlation_id uuid,
  p_celebrity_id uuid, p_notice_id uuid, p_items jsonb, p_with_source boolean default false, p_loaded jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_before jsonb;
  v_after jsonb;
  v_keep uuid[] := '{}';
  v_row jsonb;
  v_position integer := 0;
  v_id uuid;
  v_existing public.notice_items;
  v_confirmed boolean;
  v_public boolean;
  v_category text;
  v_source text;
begin
  perform public.fan_web_lock_active_user(p_actor_app_user_id);
  perform public.assert_channel_writer(p_actor_app_user_id, p_actor_admin_allowlist_id, p_celebrity_id);
  perform 1 from public.celebrity_notices where id = p_notice_id and celebrity_id = p_celebrity_id for update;
  if not found then raise exception 'NOTICE_ITEMS_NOT_FOUND' using errcode = 'P0002'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 30 then
    raise exception 'NOTICE_ITEMS_INVALID' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(public.notice_item_json(i, true) order by i.sort_order, i.created_at), '[]'::jsonb) into v_before
    from public.notice_items i where i.notice_id = p_notice_id;
  -- The rows the editor read, compared under the notice lock: an added, changed or removed row means it read an older list.
  -- An editor from before this check sends nothing; it is refused only once the creator has written on the post.
  if p_loaded is null then
    if exists (select 1 from public.notice_items where notice_id = p_notice_id and updated_by_kind = 'creator') then
      raise exception 'NOTICE_ITEMS_STALE' using errcode = 'P0001';
    end if;
  elsif jsonb_typeof(p_loaded) is distinct from 'array' then
    raise exception 'NOTICE_ITEMS_INVALID' using errcode = '22023';
  elsif jsonb_array_length(p_loaded) <> (select count(*) from public.notice_items where notice_id = p_notice_id)
    or exists (select 1 from public.notice_items i where i.notice_id = p_notice_id and not exists (
      select 1 from jsonb_array_elements(p_loaded) l where (l->>'id')::uuid = i.id and (l->>'updatedAt')::timestamptz = i.updated_at)) then
    raise exception 'NOTICE_ITEMS_STALE' using errcode = 'P0001';
  end if;
  for v_row in select value from jsonb_array_elements(p_items) loop
    v_source := case when v_row ? 'sourceKind' then v_row->>'sourceKind' else 'ai' end;
    v_category := v_row->>'category';
    v_confirmed := coalesce((v_row->>'creatorConfirmed')::boolean, false);
    v_public := coalesce((v_row->>'isPublic')::boolean, false);
    if v_public and not v_confirmed then raise exception 'NOTICE_ITEM_CONFIRMATION_REQUIRED' using errcode = '22023'; end if;
    v_id := nullif(v_row->>'id', '')::uuid;
    if v_id is not null then
      select * into v_existing from public.notice_items where id = v_id and notice_id = p_notice_id for update;
      if not found then raise exception 'NOTICE_ITEMS_INVALID' using errcode = '22023'; end if;
      if not (v_row ? 'sourceKind') then v_source := v_existing.source_kind; end if;
      -- Compare under the row lock, including writes from editors that omit sourceKind.
      if row(v_category, nullif(btrim(v_row->>'brand'), ''), btrim(v_row->>'name'))
          is distinct from row(v_existing.category, v_existing.brand, v_existing.name)
        and (btrim(v_row->>'creatorConfirmedNote', E' \t\r\n') = btrim(v_existing.creator_confirmed_note, E' \t\r\n')
          or (v_source = 'creator' and coalesce(v_row->>'creatorConfirmedNote','') !~ '[^[:space:]]')) then
        raise exception 'NOTICE_ITEM_STALE_EVIDENCE' using errcode = '22023';
      end if;
      update public.notice_items set category = v_category, source_kind = v_source,
        brand = nullif(btrim(v_row->>'brand'), ''), name = btrim(v_row->>'name'), price_band = nullif(btrim(v_row->>'priceBand'), ''),
        link_url = nullif(btrim(v_row->>'linkUrl'), ''), comment = nullif(btrim(v_row->>'comment'), ''),
        region = nullif(btrim(v_row->>'region'), ''), address = nullif(btrim(v_row->>'address'), ''), hours = nullif(btrim(v_row->>'hours'), ''),
        access_note = nullif(btrim(v_row->>'accessNote'), ''), lat = nullif(v_row->>'lat', '')::numeric, lng = nullif(v_row->>'lng', '')::numeric,
        image_url = case when v_row ? 'imageUrl' then nullif(btrim(v_row->>'imageUrl'), '') else v_existing.image_url end,
        image_source_url = case when v_row ? 'imageSourceUrl' then nullif(btrim(v_row->>'imageSourceUrl'), '') else v_existing.image_source_url end,
        is_public = v_public, is_ad = coalesce((v_row->>'isAd')::boolean, false), sort_order = v_position,
        creator_confirmed_at = case when v_confirmed then coalesce(v_existing.creator_confirmed_at, clock_timestamp()) end,
        creator_confirmed_note = case when v_confirmed or v_source = 'creator' then nullif(btrim(v_row->>'creatorConfirmedNote'), '') end,
        updated_by_kind = 'kyaa', updated_by_app_user_id = p_actor_app_user_id, updated_by_admin_allowlist_id = p_actor_admin_allowlist_id,
        updated_at = clock_timestamp()
        where id = v_id;
    else
      insert into public.notice_items(notice_id, source_kind, category, brand, name, price_band, link_url, comment, region, address, hours, access_note, lat, lng,
        image_url, image_source_url, is_public, is_ad, sort_order, creator_confirmed_at, creator_confirmed_note, updated_by_kind, updated_by_app_user_id, updated_by_admin_allowlist_id)
      values (p_notice_id, v_source, v_category, nullif(btrim(v_row->>'brand'), ''), btrim(v_row->>'name'), nullif(btrim(v_row->>'priceBand'), ''),
        nullif(btrim(v_row->>'linkUrl'), ''), nullif(btrim(v_row->>'comment'), ''), nullif(btrim(v_row->>'region'), ''), nullif(btrim(v_row->>'address'), ''),
        nullif(btrim(v_row->>'hours'), ''), nullif(btrim(v_row->>'accessNote'), ''), nullif(v_row->>'lat', '')::numeric, nullif(v_row->>'lng', '')::numeric,
        nullif(btrim(v_row->>'imageUrl'), ''), nullif(btrim(v_row->>'imageSourceUrl'), ''), v_public, coalesce((v_row->>'isAd')::boolean, false), v_position,
        case when v_confirmed then clock_timestamp() end, case when v_confirmed or v_source = 'creator' then nullif(btrim(v_row->>'creatorConfirmedNote'), '') end,
        'kyaa', p_actor_app_user_id, p_actor_admin_allowlist_id)
      returning id into v_id;
    end if;
    v_keep := v_keep || v_id;
    v_position := v_position + 1;
  end loop;
  delete from public.notice_items where notice_id = p_notice_id and not (id = any(v_keep));
  select coalesce(jsonb_agg(public.notice_item_json(i, true) order by i.sort_order, i.created_at), '[]'::jsonb) into v_after
    from public.notice_items i where i.notice_id = p_notice_id;
  insert into public.notice_item_revisions(notice_id, changed_by_kind, changed_by_app_user_id, correlation_id, before_items, after_items)
    values (p_notice_id, 'kyaa', p_actor_app_user_id, p_correlation_id, v_before, v_after);
  insert into public.audit_logs(actor_app_user_id, actor_admin_allowlist_id, action, entity_type, entity_id, correlation_id, before_after_summary)
    values (p_actor_app_user_id, p_actor_admin_allowlist_id, 'notice.items.saved', 'celebrity_notice', p_notice_id::text, p_correlation_id,
      jsonb_build_object('before', jsonb_array_length(v_before), 'after', jsonb_array_length(v_after)));
  -- Revisions always retain the source. Only filter the response to an older editor.
  if p_with_source is not true then
    select coalesce(jsonb_agg(value - 'sourceKind' order by ordinality), '[]'::jsonb)
      into v_after from jsonb_array_elements(v_after) with ordinality;
  end if;
  return jsonb_build_object('items', v_after);
end $$;

revoke all on function public.save_notice_items(uuid, uuid, uuid, uuid, uuid, jsonb, boolean, jsonb) from public, anon, authenticated;
revoke all on function public.read_my_daily_posts(uuid, public.content_locale) from public, anon, authenticated;
revoke all on function public.read_my_daily_item(uuid, uuid) from public, anon, authenticated;
revoke all on function public.write_my_daily_item(uuid, text, uuid, uuid, timestamptz, jsonb, uuid, uuid[]) from public, anon, authenticated;
revoke all on function public.search_my_daily_items(uuid, text, text) from public, anon, authenticated;
grant execute on function public.save_notice_items(uuid, uuid, uuid, uuid, uuid, jsonb, boolean, jsonb) to service_role;
grant execute on function public.read_my_daily_posts(uuid, public.content_locale) to service_role;
grant execute on function public.read_my_daily_item(uuid, uuid) to service_role;
grant execute on function public.write_my_daily_item(uuid, text, uuid, uuid, timestamptz, jsonb, uuid, uuid[]) to service_role;
grant execute on function public.search_my_daily_items(uuid, text, text) to service_role;

notify pgrst, 'reload schema';
commit;
