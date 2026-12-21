-- WAVE2-SHORTLINK-ALERT-1221: hourly summary of the kyaa wave round-2 like event for the KYAA-ALERT room.
-- Counts only (no member names, emails or ids leave the database). The web app sends the text; this keeps one send per hour.
-- Apply before the web release; the web code skips the summary while these functions are missing.
begin;
set local lock_timeout = '5s';

create table public.wave_like_digest_hours (
  hour_start timestamptz primary key,
  claimed_at timestamptz not null default clock_timestamp(),
  attempt_count integer not null default 1 check (attempt_count between 1 and 3),
  sent_at timestamptz
);
alter table public.wave_like_digest_hours enable row level security;
revoke all on public.wave_like_digest_hours from public, anon, authenticated, service_role;
comment on table public.wave_like_digest_hours is 'One row per reported hour of the kyaa wave round-2 like summary; keeps a cron tick from sending the same hour twice.';

-- Claims the hour that ended at the last full hour (Seoul and UTC hours line up) and returns its counts.
-- Null when the notice is not published, the hour had no like and no short-link visit, or the hour is already sent or being sent.
-- A claim that was not finished (send failed) can be taken again after 4 minutes, three tries in all.
create function public.claim_wave_like_digest(p_notice_slug text, p_visit_campaign text, p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_end timestamptz := date_trunc('hour', p_now);
  v_start timestamptz := date_trunc('hour', p_now) - interval '1 hour';
  v_notice uuid; v_likes integer; v_new integer; v_visits integer; v_total integer;
begin
  select id into v_notice from public.home_notices
    where slug = p_notice_slug and publication_status = 'published' and archived_at is null;
  if v_notice is null then return null; end if;
  select count(*), count(*) filter (where u.created_at >= v_start) into v_likes, v_new
    from public.home_notice_reactions r
    join public.app_users u on u.id = r.app_user_id and u.status = 'active'
    where r.notice_id = v_notice and r.reaction = 'like' and r.updated_at >= v_start and r.updated_at < v_end;
  select count(*) into v_visits from public.outbound_link_visits
    where campaign = p_visit_campaign and created_at >= v_start and created_at < v_end;
  if v_likes = 0 and v_visits = 0 then return null; end if;
  insert into public.wave_like_digest_hours(hour_start) values (v_start) on conflict (hour_start) do nothing;
  if not found then
    update public.wave_like_digest_hours set claimed_at = clock_timestamp(), attempt_count = attempt_count + 1
      where hour_start = v_start and sent_at is null and attempt_count < 3 and claimed_at < clock_timestamp() - interval '4 minutes';
    if not found then return null; end if;
  end if;
  select count(*) into v_total from public.home_notice_reactions r
    join public.app_users u on u.id = r.app_user_id and u.status = 'active'
    where r.notice_id = v_notice and r.reaction = 'like';
  return jsonb_build_object('hourStart', v_start, 'hourEnd', v_end, 'likes', v_likes, 'newMembers', v_new, 'visits', v_visits, 'totalLikes', v_total);
end $$;

create function public.finish_wave_like_digest(p_hour_start timestamptz)
returns void language sql security definer set search_path = '' as $$
  update public.wave_like_digest_hours set sent_at = clock_timestamp() where hour_start = p_hour_start and sent_at is null;
$$;

revoke all on function public.claim_wave_like_digest(text, text, timestamptz), public.finish_wave_like_digest(timestamptz)
  from public, anon, authenticated;
grant execute on function public.claim_wave_like_digest(text, text, timestamptz), public.finish_wave_like_digest(timestamptz)
  to service_role;
notify pgrst, 'reload schema';
commit;
