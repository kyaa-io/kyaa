-- chemi_match_finish_stages locked the play row (FOR UPDATE) before it took the member lock inside chemi_match_finish.
-- chemi_cancel_play, chemi_refund_play, chemi_run_finish and chemi_course_finish take the member lock first and the play row second.
-- A finish and a cancel of the same play that overlap therefore waited on each other: PostgreSQL ended one of them with
-- "deadlock detected" (40P01), so the score submission or the cancel failed with CHEMI_UNAVAILABLE.
-- The body below is the 20270114190000 definition with one added first statement: take the member lock before the row.
-- Privileges are kept by create or replace; nothing else about the function changes.
create or replace function public.chemi_match_finish_stages(p_user uuid,p_play uuid,p_score integer,p_log jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  play public.chemi_game_plays;
  receipt jsonb;
  reached int := (p_log->>'stage')::int;
  title text;
  awarded text;
  excitement int;
begin
  perform public.chemi_lock_user(p_user,false);
  select * into play from public.chemi_game_plays
    where id=p_play and user_id=p_user and game='match' for update;
  if not found or reached is null or reached not between 1 and 5 then raise exception 'CHEMI_INVALID'; end if;
  receipt := public.chemi_match_finish(p_user,p_play,p_score,p_log);
  if play.match_stage_reward is not null then return receipt || play.match_stage_reward; end if;
  -- The legacy three-round scale cannot be compared with SNAP points.
  -- Keep the old play intact and switch this week's best on the first positive new score.
  if p_score > 0 then
    update public.chemi_game_weeks w set best_play_id=p_play,best_score=p_score,best_at=clock_timestamp()
      where w.user_id=p_user and w.game='match'
        and w.week_start=date_trunc('week',now() at time zone 'Asia/Seoul')::date
        and exists(select 1 from public.chemi_game_plays old
          where old.id=w.best_play_id and not (old.input_log ? 'stage'));
  end if;
  insert into public.chemi_minis(user_id,character) values(p_user,play.character)
    on conflict do nothing;
  select least(4, greatest(0,100-coalesce((meters->>'excitement')::int,0))) into excitement
    from public.chemi_minis where user_id=p_user and character=play.character for update;
  update public.chemi_minis set meters=jsonb_set(meters,'{excitement}',
    to_jsonb(coalesce((meters->>'excitement')::int,0)+excitement)), meters_at=clock_timestamp()
    where user_id=p_user and character=play.character;
  if reached > 1 then
    title:='match_stage_'||reached;
    insert into public.chemi_titles(user_id,title_code) values(p_user,title)
      on conflict do nothing returning title_code into awarded;
  end if;
  play.match_stage_reward:=jsonb_build_object('excitement',excitement,'titleStage',
    case when awarded is not null then reached end);
  update public.chemi_game_plays set match_stage_reward=play.match_stage_reward where id=p_play;
  return receipt || play.match_stage_reward;
end $$;
