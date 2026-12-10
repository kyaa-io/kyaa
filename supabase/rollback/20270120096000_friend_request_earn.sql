-- Rollback of 20270120096000_friend_request_earn.sql (web first: without the read the profile window draws no +1 on "친구 추가하기"
-- for a signed-in member, and a request pays again only when it is accepted). Points already paid for a request stay paid.
begin;
set local lock_timeout = '5s';
do $$
declare definition text;
  anchor text := $a$where f.id = p_source and f.status in ('pending', 'accepted') and p_actor in (f.requester_id, f.addressee_id);$a$;
  original text := $r$where f.id = p_source and f.status = 'accepted' and p_actor in (f.requester_id, f.addressee_id);$r$;
begin
  definition := pg_get_functiondef('public.record_social_earn(uuid,text,uuid)'::regprocedure);
  if position(original in definition) > 0 then return; end if;
  if length(definition) - length(replace(definition, anchor, '')) <> length(anchor) then
    raise exception 'FRIEND_REQUEST_EARN_ROLLBACK_DRIFT'; end if;
  execute replace(definition, anchor, original);
end $$;
drop function if exists public.read_social_earn_friend_offer(uuid, uuid);
notify pgrst, 'reload schema';
commit;
