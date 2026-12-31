-- Publication review is independent of who supplied the item.
begin;
set local lock_timeout='5s';

alter table public.notice_items
  add column source_kind text not null default 'ai' check (source_kind in ('ai','creator')),
  add constraint notice_items_creator_evidence check (
    source_kind <> 'creator' or (creator_confirmed_note is not null and creator_confirmed_note ~ '[^[:space:]]')
  );

create or replace function public.notice_item_json(i public.notice_items, p_admin boolean)
returns jsonb language sql immutable set search_path='' as $$
  select jsonb_build_object('id',i.id,'category',i.category,'brand',i.brand,'name',i.name,'priceBand',i.price_band,
    'linkUrl',i.link_url,'comment',i.comment,'region',i.region,'address',i.address,'hours',i.hours,'accessNote',i.access_note,
    'lat',i.lat,'lng',i.lng,'isAd',i.is_ad,'sortOrder',i.sort_order)
    || case when p_admin then jsonb_build_object('isPublic',i.is_public,'creatorConfirmed',i.creator_confirmed_at is not null,
      'creatorConfirmedNote',i.creator_confirmed_note,'updatedAt',i.updated_at) else '{}'::jsonb end
    -- Omit the default for older strict readers, including the admin editor.
    || case when i.source_kind <> 'creator' then '{}'::jsonb
            when p_admin then jsonb_build_object('sourceKind','creator')
            else jsonb_build_object('verifiedByCreator',true) end
    -- Only when set: the reader's strict schema of the previous release keeps accepting every row without a photo.
    || case when i.image_url is not null then jsonb_build_object('imageUrl',i.image_url) else '{}'::jsonb end
    || case when p_admin and i.image_source_url is not null then jsonb_build_object('imageSourceUrl',i.image_source_url) else '{}'::jsonb end
$$;

-- Replace the signatures atomically so calls without the option are unambiguous.
drop function public.read_admin_notice_items(uuid, uuid, uuid, uuid);
drop function public.save_notice_items(uuid, uuid, uuid, uuid, uuid, jsonb);

create function public.read_admin_notice_items(p_actor_app_user_id uuid, p_actor_admin_allowlist_id uuid, p_celebrity_id uuid, p_notice_id uuid, p_with_source boolean default false)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform public.assert_channel_reader(p_actor_app_user_id, p_actor_admin_allowlist_id, p_celebrity_id);
  if not exists (select 1 from public.celebrity_notices where id = p_notice_id and celebrity_id = p_celebrity_id) then
    raise exception 'NOTICE_ITEMS_NOT_FOUND' using errcode = 'P0002';
  end if;
  return jsonb_build_object('items', (select coalesce(jsonb_agg(
    case when p_with_source then public.notice_item_json(i, true)
         else public.notice_item_json(i, true) - 'sourceKind' end order by i.sort_order, i.created_at), '[]'::jsonb)
    from public.notice_items i where i.notice_id = p_notice_id));
end $$;

create function public.save_notice_items(p_actor_app_user_id uuid, p_actor_admin_allowlist_id uuid, p_correlation_id uuid,
  p_celebrity_id uuid, p_notice_id uuid, p_items jsonb, p_with_source boolean default false)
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

revoke all on function public.read_admin_notice_items(uuid, uuid, uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function public.save_notice_items(uuid, uuid, uuid, uuid, uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.read_admin_notice_items(uuid, uuid, uuid, uuid, boolean) to service_role;
grant execute on function public.save_notice_items(uuid, uuid, uuid, uuid, uuid, jsonb, boolean) to service_role;

notify pgrst, 'reload schema';
commit;
