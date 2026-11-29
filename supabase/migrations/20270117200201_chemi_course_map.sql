-- 최애 런 콘텐츠 맵(안동 편): 맵마다 하루 무료 3판·추가 판 사다리·첫 완주 도장과 마일리지·맵별 랭킹.
-- 판 종류를 'course' 로 분리해 기존 최애 런의 하루 판 수와 섞이지 않게 한다.
alter table public.chemi_game_plays drop constraint chemi_game_plays_game_check,
  add check (game in ('run','match','course'));
alter table public.chemi_game_plays
  add column course_prefix jsonb,
  add column course_result jsonb,
  add column course_cleared boolean not null default false,
  add column course_stars smallint,
  add column course_cards smallint;

-- 같은 날 같은 칸 중복 방지는 최애 런·짝 맞추기와 같고, 맵은 맵 id 별로 따로 센다.
drop index public.chemi_active_play_slot;
create unique index chemi_active_play_slot on public.chemi_game_plays(user_id,game,kst_date,slot_kind,slot_no)
  where status<>'refunded' and game<>'course';
create unique index chemi_course_active_slot on public.chemi_game_plays(user_id,map,kst_date,slot_kind,slot_no)
  where status<>'refunded' and game='course';
create index chemi_course_plays_idx on public.chemi_game_plays(map,score desc) where game='course' and status='verified' and course_cleared;

create table public.chemi_courses (
  id text primary key check (id ~ '^[a-z][a-z0-9_-]{0,31}$'),
  -- 첫 완주 도장·마일리지는 맵을 연 날부터 reward_days 안에 깬 사람만. 받은 도장은 영구.
  opens_at timestamptz not null default now(),
  reward_days integer not null default 14 check (reward_days > 0),
  clear_mileage integer not null default 100 check (clear_mileage >= 0)
);
insert into public.chemi_courses(id) values ('andong');

create table public.chemi_course_stamps (
  user_id uuid not null references public.app_users(id) on delete cascade,
  course text not null references public.chemi_courses(id),
  play_id uuid references public.chemi_game_plays(id) on delete set null,
  first_cleared_at timestamptz not null default now(),
  best_stars smallint not null default 1 check (best_stars between 1 and 3),
  gold_at timestamptz,
  rewarded integer not null default 0 check (rewarded >= 0),
  primary key (user_id, course)
);
alter table public.chemi_courses enable row level security;
alter table public.chemi_course_stamps enable row level security;
revoke all on public.chemi_courses, public.chemi_course_stamps from public, anon, authenticated;

create function public.chemi_course_open(p_course text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('course',id,'opensAt',opens_at,'rewardEndsAt',opens_at + make_interval(days => reward_days),
    'rewardOpen',now() < opens_at + make_interval(days => reward_days),'mileage',clear_mileage)
  from public.chemi_courses where id=p_course
$$;

create function public.chemi_course_issue_play(p_user uuid,p_course text,p_request_key uuid,p_extra boolean,
  p_expected_cost integer default null,p_prefix jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  play public.chemi_game_plays;
  fingerprint text := encode(sha256(convert_to(jsonb_build_array('course',p_course,p_extra,coalesce(md5(p_prefix::text),''))::text,'UTF8')),'hex');
  d date;
  bucket text := case when p_extra then 'extra' else 'free' end;
  slot integer;
  used integer;
  price integer;
begin
  perform public.chemi_lock_user(p_user,p_extra);
  d := public.dukjil_kst_date();
  if p_extra is null or p_request_key is null or not exists(select from public.chemi_courses where id=p_course) then raise exception 'CHEMI_INVALID'; end if;
  select * into play from public.chemi_game_plays where user_id=p_user and request_key=p_request_key;
  if found then
    if play.request_hash<>fingerprint then raise exception 'CHEMI_REQUEST_KEY_REUSED'; end if;
    return jsonb_build_object('playId',play.id,'seed',play.seed,'replayed',true);
  end if;
  if p_extra and (select count(*) from public.chemi_game_plays
    where user_id=p_user and game='course' and map=p_course and kst_date=d and slot_kind='free' and status<>'refunded') < 3 then
    raise exception 'CHEMI_LIMIT';
  end if;
  if p_extra then
    select count(*),coalesce(max(slot_no),0)+1 into used,slot from public.chemi_game_plays
      where user_id=p_user and game='course' and map=p_course and kst_date=d and slot_kind='extra' and status<>'refunded';
    price := public.chemi_game_price(used);
    if price is distinct from p_expected_cost then raise exception 'CHEMI_LIMIT'; end if;
  else
    select min(n) into slot from generate_series(1,3) n where not exists(
      select from public.chemi_game_plays where user_id=p_user and game='course' and map=p_course and kst_date=d and slot_kind=bucket and slot_no=n and status<>'refunded');
    if slot is null then raise exception 'CHEMI_LIMIT'; end if;
  end if;
  insert into public.chemi_game_plays(user_id,game,character,map,kst_date,slot_kind,slot_no,request_key,request_hash,seed,course_prefix)
    values(p_user,'course','elina',p_course,d,bucket,slot,p_request_key,fingerprint,1125,p_prefix)
    returning * into play;
  if p_extra then
    begin
      update public.chemi_game_plays set ledger_id=public.group_wallet_post(p_user,'fan_point',-price,'chemi_game_extra',play.id)
        where id=play.id;
    exception when raise_exception then
      if sqlerrm in ('GROUP_WALLET_INVALID','GROUP_WALLET_UNAVAILABLE','GROUP_WALLET_WRITE_FENCED') then raise exception 'CHEMI_UNAVAILABLE'; end if;
      raise;
    end;
  end if;
  return jsonb_build_object('playId',play.id,'seed',play.seed,'replayed',false);
end $$;

create function public.chemi_course_info(p_user uuid,p_play uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('playId',id,'seed',seed,'issuedAt',issued_at,'status',status,'prefix',course_prefix)
  from public.chemi_game_plays where user_id=p_user and id=p_play and game='course'
$$;

create function public.chemi_course_leave(p_user uuid,p_play uuid) returns jsonb
language sql security definer set search_path = '' as $$
  with abandoned as (
    update public.chemi_game_plays set status='void'
    where id=p_play and user_id=p_user and game='course' and status='issued' returning id
  ) select jsonb_build_object('left',exists(select from abandoned))
$$;

-- 취소는 기존 함수를 그대로 쓰되 'course' 도 받는다.
create or replace function public.chemi_cancel_play(p_user uuid, p_game text, p_request_key uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare play public.chemi_game_plays;
begin
  if p_request_key is null or p_game is null or p_game not in ('match','run','course') then raise exception 'CHEMI_INVALID'; end if;
  perform public.chemi_lock_user(p_user,true);
  select * into play from public.chemi_game_plays where user_id=p_user and request_key=p_request_key for update;
  if not found then
    insert into public.chemi_game_plays(user_id,game,character,map,kst_date,slot_kind,slot_no,request_key,request_hash,seed,status)
      values(p_user,p_game,'dosa','cancelled',public.dukjil_kst_date(),'free',1,p_request_key,
        encode(sha256(convert_to('cancelled','UTF8')),'hex'),0,'refunded');
    return jsonb_build_object('refunded',false);
  end if;
  if play.game<>p_game then raise exception 'CHEMI_INVALID'; end if;
  if play.status='refunded' then return jsonb_build_object('refunded',true); end if;
  if play.status<>'issued' or play.issued_at<now()-interval '30 seconds' then
    return jsonb_build_object('refunded',false);
  end if;
  perform public.chemi_refund_play(p_user,play.id);
  return jsonb_build_object('refunded',true);
end $$;

create function public.chemi_course_ranking(p_viewer uuid,p_course text,p_period text default 'week') returns jsonb
language sql stable security definer set search_path = '' as $$
  with best as (
    select distinct on (p.user_id) p.user_id,p.score,p.submitted_at
    from public.chemi_game_plays p
    where p.game='course' and p.map=p_course and p.status='verified' and p.course_cleared and p.user_id is not null
      and (p_period='all' or (p.submitted_at at time zone 'Asia/Seoul')::date >= date_trunc('week',now() at time zone 'Asia/Seoul')::date)
    order by p.user_id,p.score desc,p.submitted_at
  ), ordered as (
    select b.*,row_number() over(order by b.score desc,b.submitted_at,b.user_id) as place from best b
  ), mine as (select place from ordered where user_id=p_viewer)
  select coalesce(jsonb_agg(jsonb_build_object(
    'place',r.place,'nickname',coalesce(up.nickname,''),'character','elina','score',r.score,
    'isMe',coalesce(r.user_id=p_viewer,false)
  ) order by r.place),'[]'::jsonb)
  from ordered r left join public.user_profiles up on up.app_user_id=r.user_id
  where r.place<=20 or r.user_id=p_viewer or r.place between (select place-1 from mine) and (select place+1 from mine)
$$;

create function public.chemi_course_lobby(p_user uuid,p_course text,p_reward boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare sound boolean; free_used integer; extra_used integer; st public.chemi_course_stamps; info jsonb;
begin
  perform public.chemi_lock_user(p_user,false);
  info := public.chemi_course_open(p_course);
  if info is null then raise exception 'CHEMI_INVALID'; end if;
  select sound_on into sound from public.chemi_user_state where user_id=p_user;
  select count(*) filter(where slot_kind='free'),count(*) filter(where slot_kind='extra')
  into free_used,extra_used from public.chemi_game_plays
  where user_id=p_user and game='course' and map=p_course and kst_date=public.dukjil_kst_date() and status<>'refunded';
  select * into st from public.chemi_course_stamps s where s.user_id=p_user and s.course=p_course;
  return jsonb_build_object('sound',coalesce(sound,false),'freeRemaining',3-free_used,
    'extraCost',public.chemi_game_price(extra_used),'points',public.group_wallet_balance(p_user,'fan_point'),
    'open',info,'rewardOpen',p_reward and (info->>'rewardOpen')::boolean and st.user_id is null,
    'stamp',case when st.user_id is null then null else jsonb_build_object('stars',st.best_stars,
      'gold',st.gold_at is not null,'clearedAt',st.first_cleared_at,'rewarded',st.rewarded) end);
end $$;

create function public.chemi_course_finish(p_user uuid,p_play uuid,p_score integer,p_log jsonb,
  p_cleared boolean,p_stars integer,p_cards integer,p_reward boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare play public.chemi_game_plays; c public.chemi_courses; st public.chemi_course_stamps;
  is_first boolean := false; is_gold boolean := false; reward integer := 0; result jsonb; week_place integer;
  window_open boolean;
begin
  perform public.chemi_lock_user(p_user,true);
  select * into play from public.chemi_game_plays where id=p_play and user_id=p_user and game='course' for update;
  if not found then raise exception 'CHEMI_INVALID'; end if;
  if play.status='verified' and play.score=p_score and play.input_log=p_log then return play.course_result; end if;
  if play.status<>'issued' or p_score is null or p_score<0 or p_stars not between 0 and 3 or p_cards not between 0 and 5
    or (p_cleared and p_stars<1) or (not p_cleared and p_stars<>0) then raise exception 'CHEMI_INVALID'; end if;
  select * into c from public.chemi_courses where id=play.map;
  window_open := now() < c.opens_at + make_interval(days => c.reward_days);
  if p_cleared then
    -- 첫 완주 도장은 보상 기간 안에 깬 사람만. 한 번 받은 도장은 영구.
    if window_open then
      insert into public.chemi_course_stamps(user_id,course,play_id,best_stars) values(p_user,play.map,p_play,p_stars)
        on conflict do nothing;
      is_first := found;
    end if;
    select * into st from public.chemi_course_stamps s where s.user_id=p_user and s.course=play.map for update;
    if is_first and p_reward and c.clear_mileage > 0 then
      perform public.group_wallet_post(p_user,'fan_point',c.clear_mileage,'chemi_reward',p_play);
      reward := c.clear_mileage;
      update public.chemi_course_stamps s set rewarded=reward where s.user_id=p_user and s.course=play.map;
    end if;
    if st.user_id is not null then
      if p_stars=3 and st.gold_at is null then
        update public.chemi_course_stamps s set gold_at=clock_timestamp(),best_stars=3 where s.user_id=p_user and s.course=play.map;
        is_gold := true;
      elsif p_stars>st.best_stars then
        update public.chemi_course_stamps s set best_stars=p_stars where s.user_id=p_user and s.course=play.map;
      end if;
    end if;
  end if;
  update public.chemi_game_plays set status='verified',score=p_score,input_log=p_log,submitted_at=clock_timestamp(),
    course_cleared=p_cleared,course_stars=p_stars,course_cards=p_cards where id=p_play;
  select (r.e->>'place')::integer into week_place
    from jsonb_array_elements(public.chemi_course_ranking(p_user,play.map,'week')) r(e) where (r.e->>'isMe')::boolean;
  result := jsonb_build_object('score',p_score,'cleared',p_cleared,'stars',p_stars,'cards',p_cards,
    'firstClear',is_first,'gold',is_gold,'reward',reward,'weekPlace',week_place,'stamped',st.user_id is not null);
  update public.chemi_game_plays set course_result=result where id=p_play;
  return result;
end $$;

create function public.chemi_course_stamp_list(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('course',course,'stars',best_stars,'gold',gold_at is not null,
    'clearedAt',first_cleared_at) order by first_cleared_at),'[]'::jsonb)
  from public.chemi_course_stamps where user_id=p_user
$$;

revoke all on function public.chemi_course_open(text),
  public.chemi_course_issue_play(uuid,text,uuid,boolean,integer,jsonb),public.chemi_course_info(uuid,uuid),
  public.chemi_course_leave(uuid,uuid),public.chemi_cancel_play(uuid,text,uuid),public.chemi_course_ranking(uuid,text,text),
  public.chemi_course_lobby(uuid,text,boolean),public.chemi_course_finish(uuid,uuid,integer,jsonb,boolean,integer,integer,boolean),
  public.chemi_course_stamp_list(uuid) from public,anon,authenticated;
grant execute on function public.chemi_course_open(text),
  public.chemi_course_issue_play(uuid,text,uuid,boolean,integer,jsonb),public.chemi_course_info(uuid,uuid),
  public.chemi_course_leave(uuid,uuid),public.chemi_cancel_play(uuid,text,uuid),public.chemi_course_ranking(uuid,text,text),
  public.chemi_course_lobby(uuid,text,boolean),public.chemi_course_finish(uuid,uuid,integer,jsonb,boolean,integer,integer,boolean),
  public.chemi_course_stamp_list(uuid) to service_role;
