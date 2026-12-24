-- FLENO pop-up stamp alerts name the member by the whole verified email (the ops room asked for it, 2026-12-24 14:24); before, the nickname alone, or '?' for a member with no profile row.
-- The nickname follows in brackets when there is one. Only the queued line changes: same rules, same answer. Lines already queued keep the text they were written with.
-- app_users.verified_email is not null, so every member has one; the room is the operator-only KYAA-ALERT room (no member sees these lines).
begin;

create or replace function public.popup_stamp_check_in(p_user uuid, p_slug text, p_code text, p_method text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  tour public.popup_stamp_tours;
  booth public.popup_stamp_booths;
  normalized text := upper(btrim(coalesce(p_code, '')));
  wrong integer;
  inserted integer;
  stamped integer;
  total integer;
  newly_entered boolean := false;
  who text;
  today_count integer;
  entry_count integer;
begin
  if p_user is null or p_method not in ('code', 'qr') then raise exception 'POPUP_STAMP_INVALID_REQUEST'; end if;
  select * into tour from public.popup_stamp_tours where slug = p_slug;
  if not found then raise exception 'POPUP_STAMP_NOT_FOUND'; end if;
  if clock_timestamp() < tour.starts_at or clock_timestamp() >= tour.ends_at then
    return jsonb_build_object('status', 'closed');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('popup_stamp:' || p_slug || ':' || p_user::text, 0));
  select count(*) into wrong from public.popup_stamp_wrong_codes
    where app_user_id = p_user and tour_slug = p_slug and created_at > clock_timestamp() - interval '10 minutes';
  if wrong >= 8 then return jsonb_build_object('status', 'rate_limited'); end if;
  select * into booth from public.popup_stamp_booths where tour_slug = p_slug and code = normalized;
  if not found then
    insert into public.popup_stamp_wrong_codes(tour_slug, app_user_id) values (p_slug, p_user);
    return jsonb_build_object('status', 'wrong_code', 'attemptsLeft', greatest(0, 7 - wrong));
  end if;
  insert into public.popup_stamp_checkins(tour_slug, position, app_user_id, method)
    values (p_slug, booth.position, p_user, p_method) on conflict do nothing;
  get diagnostics inserted = row_count;
  select count(*) into stamped from public.popup_stamp_checkins where tour_slug = p_slug and app_user_id = p_user;
  select count(*) into total from public.popup_stamp_booths where tour_slug = p_slug;
  if stamped = total then
    insert into public.popup_stamp_entries(tour_slug, app_user_id) values (p_slug, p_user) on conflict do nothing;
    get diagnostics newly_entered = row_count;
  end if;
  if inserted = 1 then
    select coalesce(nullif(btrim(u.verified_email), ''), left(u.id::text, 8))
        || coalesce(' (' || nullif(btrim(p.nickname), '') || ')', '') into who
      from public.app_users u left join public.user_profiles p on p.app_user_id = u.id where u.id = p_user;
    select count(*) into today_count from public.popup_stamp_checkins c
      where c.tour_slug = p_slug
        and (c.created_at at time zone 'Asia/Seoul')::date = (clock_timestamp() at time zone 'Asia/Seoul')::date;
    insert into public.popup_stamp_telegram_deliveries(tour_slug, body) values (p_slug,
      format('[FLENO 팝업] 스탬프 %s/%s · %s · %s · 오늘 누적 출석 %s', stamped, total, booth.brand_name, coalesce(who, '?'), today_count));
    if newly_entered then
      select count(*) into entry_count from public.popup_stamp_entries where tour_slug = p_slug;
      insert into public.popup_stamp_telegram_deliveries(tour_slug, body) values (p_slug,
        format('[FLENO 팝업] 럭키드로우 응모 완료 · 누적 응모 %s', entry_count));
    end if;
  end if;
  return jsonb_build_object('status', case when inserted = 1 then 'checked_in' else 'already' end,
    'position', booth.position, 'brandKey', booth.brand_key, 'brandName', booth.brand_name, 'stamped', stamped, 'total', total,
    'entered', stamped = total, 'newlyEntered', newly_entered);
end $$;

commit;
