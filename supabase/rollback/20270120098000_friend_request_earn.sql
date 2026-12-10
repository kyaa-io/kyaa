-- Rollback of 20270120098000_friend_request_earn.sql (web first: without the read the profile window draws no +1 on "친구 추가하기"
-- for a signed-in member, and a request pays again only when it is accepted). Points already paid for a request stay paid.
begin;
set local lock_timeout = '5s';
do $$
declare definition text; cap_from integer; cap_to integer;
  anchor text := $a$where f.id = p_source and f.status in ('pending', 'accepted') and p_actor in (f.requester_id, f.addressee_id);$a$;
  original text := $r$where f.id = p_source and f.status = 'accepted' and p_actor in (f.requester_id, f.addressee_id);$r$;
  cap_start text := $a$  elsif p_action = 'friend_add' and exists(select 1 from public.social_friendships f where f.id = p_source$a$;
  cap_end text := $a$    v_reason := 'REQUEST_DAY_CAP';
$a$;
begin
  definition := pg_get_functiondef('public.record_social_earn(uuid,text,uuid)'::regprocedure);
  cap_from := position(cap_start in definition); cap_to := position(cap_end in definition);
  if cap_from > 0 and cap_to > cap_from then
    definition := left(definition, cap_from - 1) || substr(definition, cap_to + length(cap_end));
  elsif cap_from > 0 or cap_to > 0 then raise exception 'FRIEND_REQUEST_EARN_ROLLBACK_DRIFT';
  end if;
  if position(original in definition) = 0 then
    if length(definition) - length(replace(definition, anchor, '')) <> length(anchor) then
      raise exception 'FRIEND_REQUEST_EARN_ROLLBACK_DRIFT'; end if;
    definition := replace(definition, anchor, original);
  end if;
  execute definition;
end $$;
drop function if exists public.read_social_earn_friend_offer(uuid, uuid);
notify pgrst, 'reload schema';
commit;
