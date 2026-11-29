-- Rollback of 20270116160000_signup_first_touch_always.sql. Roll the web back first.
-- Rows and acquisition events already written stay: they are first-touch records and the event ledger is append-only.
begin;
set local lock_timeout = '5s';

drop trigger app_users_acquisition_touch on public.app_users;
drop function public.open_app_user_acquisition_touch();
drop trigger app_user_acquisition_touches_keep_first on public.app_user_acquisition_touches;
drop function public.keep_first_acquisition_touch();

drop function public.record_app_user_acquisition_touch(uuid,jsonb,jsonb,jsonb);
create function public.record_app_user_acquisition_touch(p_app_user_id uuid, p_first jsonb, p_last jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_rows integer;
begin
  if (p_first is not null and jsonb_typeof(p_first) <> 'object') or (p_last is not null and jsonb_typeof(p_last) <> 'object') then
    raise exception 'ACQUISITION_TOUCH_INVALID' using errcode = '22023';
  end if;
  insert into public.app_user_acquisition_touches (app_user_id, first_touch, last_touch)
  select u.id, p_first, p_last
  from public.app_users u
  where u.id = p_app_user_id and u.created_at >= now() - interval '1 hour'
  on conflict (app_user_id) do nothing;
  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$$;
revoke all on function public.record_app_user_acquisition_touch(uuid,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.record_app_user_acquisition_touch(uuid,jsonb,jsonb) to service_role;

create or replace function public.signup_source_snapshot(p_user_id uuid) returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object('touch', touch.properties, 'inviter', invite.nickname)
  from public.app_users u
  left join lateral (
    select f.properties
    from public.fan_product_events f
    where f.app_user_id = u.id
      and f.source in ('acquisition.identified_handoff', 'acquisition.session_landing')
      and f.created_at between u.created_at and u.created_at + interval '10 minutes'
      and f.occurred_at between u.created_at - interval '1 day' and u.created_at + interval '1 minute'
    order by f.created_at, f.id limit 1
  ) touch on true
  left join lateral (
    select left(p.nickname, 48) as nickname
    from public.community_stamp_invite_redemptions r
    join public.user_profiles p on p.app_user_id = r.inviter_app_user_id
    where r.invitee_app_user_id = u.id
      and r.redeemed_at between u.created_at and u.created_at + interval '10 minutes'
    order by r.redeemed_at, r.id limit 1
  ) invite on true
  where u.id = p_user_id
$$;

create or replace function public.signup_source_alert_line(p_user_id uuid) returns text
language sql stable set search_path='' as $$
  select concat_ws(' · ',
    '유입: ' || coalesce(public.signup_source_site(touch) ||
      case when touch ? 'referrerHost' and public.signup_source_site(touch) <> touch->>'referrerHost'
        then '(' || (touch->>'referrerHost') || ')' else '' end,
      case touch->>'channel' when 'search' then '검색' when 'social' then 'SNS'
        when 'email' then '이메일' when 'paid' then '광고' when 'referral' then '다른 사이트' end, '직접 방문'),
    'utm ' || nullif(concat_ws('/', touch->>'utmSource', touch->>'utmMedium', touch->>'utmCampaign', touch->>'utmContent'), ''),
    '초대: ' || nullif(btrim(regexp_replace(snapshot->>'inviter', '[[:space:][:cntrl:]]+', ' ', 'g')), '')
  )
  from (select public.signup_source_snapshot(p_user_id) as snapshot) s
  cross join lateral (select snapshot->'touch' as touch) t
$$;

create or replace function public.acquisition_touch_path(p_touch jsonb) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_touch is null then 'no_cookie'
    when p_touch ? 'src' or p_touch ? 'med' or p_touch ? 'cmp' then
      concat_ws(' / ', coalesce(p_touch->>'src', '-'), coalesce(p_touch->>'med', '-'), p_touch->>'cmp')
    when p_touch ? 'clk' then 'ad click: ' || (p_touch->>'clk')
    when p_touch ? 'ref' then 'invite'
    when p_touch ? 'rh' then 'site: ' || regexp_replace(p_touch->>'rh', '^www\.', '')
    when p_touch ? 'via' then 'app: ' || (p_touch->>'via')
    else 'direct'
  end
$$;

do $$
declare
  change record;
  definition text;
begin
  for change in select * from (values
    ('public.read_admin_signup_touches(uuid,uuid,integer)'::regprocedure,
      $old$coalesce(t.first_touch->>'via', t.first_touch->>'app', 'not_captured')$old$,
      $new$coalesce(t.first_touch->>'via', t.first_touch->>'app', 'no_cookie')$new$),
    ('public.read_admin_acquisition_analytics(uuid,uuid,integer)'::regprocedure,
      $old$'live_directory','live','benefit','fan_guide','other')$old$,
      $new$'live_directory','live','benefit','fan_guide')$new$)
  ) c(target, original, replacement) loop
    definition := pg_get_functiondef(change.target);
    if strpos(definition, change.original) = 0 then
      raise exception 'Missing expected text in %', change.target;
    end if;
    execute replace(definition, change.original, change.replacement);
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
