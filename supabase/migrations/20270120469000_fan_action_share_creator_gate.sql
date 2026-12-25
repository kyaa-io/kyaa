-- MIGRATION-PROD-FN-CHAIN-ALIGN-1226: action code 12 (share / first clip stamp) checks the creator registration again.
-- 20261130000000_community_native added 12 to the creator-checked codes, and 20261130005000_confirmed_creator_likes then
-- recreated the whole function without it. Production already has 12 (its definition on 2026-12-26 was read and hashed), so
-- this file changes nothing there; it makes DEV and a database built from migrations match production.
-- Order: either way. Rollback: none in production, which had 12 before this file; elsewhere replace
-- '(1, 6, 8, 10, 12)' with '(1, 6, 8, 10)' in the same function.
begin;
set local lock_timeout = '5s';

do $$
declare
  signature regprocedure := 'public.fan_action_native_enabled(integer,uuid,uuid)'::regprocedure;
  definition text := pg_get_functiondef(signature);
begin
  if position('p_action_code not in (1, 6, 8, 10, 12)' in definition) > 0 then
    return;
  end if;
  if position('p_action_code not in (1, 6, 8, 10)' in definition) = 0 then
    raise exception 'FAN_ACTION_SHARE_GATE_SHAPE_CHANGED';
  end if;
  execute replace(definition, 'p_action_code not in (1, 6, 8, 10)', 'p_action_code not in (1, 6, 8, 10, 12)');
end
$$;

commit;
