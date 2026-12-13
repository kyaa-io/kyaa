#!/usr/bin/env bash
# A finish and a cancel of the same play must not deadlock (WALLET-STATE-MACHINE-AUDIT-1213, tightened in -R2-1213).
# chemi_match_finish_stages used to lock the play row before the member lock, while chemi_cancel_play locks the member first.
#
# No guessed sleeps: the order of the two requests is made by looking at the server.
#  - The "holder" session takes the member lock (chemi_lock_user, the same call both functions make first) and says so.
#  - Only then is the other request started, and the holder polls pg_stat_activity until that backend is really waiting on an advisory lock
#    (the two requests overlap, and the waiter is blocked on the member lock). A waiter that never shows up within 15 s fails the case.
#  - Only then does the holder run its own real call and commit.
# Both directions are covered, and each direction asserts the one outcome the serialized order allows:
#   cancel holds the lock  -> cancel refunds, the finish is refused (CHEMI_INVALID), no score;
#   finish holds the lock  -> the finish is verified with its score, the cancel refunds nothing.
# With the old order the finish-waiting case dies with "deadlock detected" (checked before the fix).
# Disposable clean-chain DB only, like reward_race.sh.
set -euo pipefail
sql() { psql -XAtq -v ON_ERROR_STOP=1 -c "$1"; }
[[ $(sql 'select current_database()') == byus_clean ]]
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
fail() { echo "finish_cancel_lock_order failed: $1" >&2; exit 1; }

# SQL block for the holder: take the member lock, wait (max 15 s) until a backend running the marked statement waits on an advisory lock, then run the real call.
holder_sql() { # $1 user, $2 marker of the waiter's statement, $3 the holder's real call
  cat <<SQL
begin;
select public.chemi_lock_user('$1',true);
select 'HOLDER_HAS_THE_LOCK';
do \$\$
declare t timestamptz := clock_timestamp();
begin
  loop
    perform pg_stat_clear_snapshot(); -- pg_stat_activity is a per-transaction snapshot; without this the loop would never see the waiter
    exit when exists (select 1 from pg_stat_activity
      where pid<>pg_backend_pid() and datname=current_database() and wait_event_type='Lock' and wait_event='advisory' and query like '%$2%');
    if clock_timestamp()-t > interval '15 seconds' then raise exception 'WAITER_NEVER_BLOCKED'; end if;
    perform pg_sleep(0.02);
  end loop;
end \$\$;
select $3;
commit;
SQL
}

# The waiter starts only after the holder has printed that it holds the member lock (otherwise the waiter could run first and nothing overlaps).
wait_for_lock() {
  local i
  for ((i=0;i<500;i++)); do grep -q HOLDER_HAS_THE_LOCK "$out/holder" 2>/dev/null && return 0; sleep 0.02; done
  fail "the holder never took the member lock: $(cat "$out/holder")"
}

# $1 game, $2 holder (cancel|finish), $3 the finish call with USER and PLAY placeholders.
round() {
  local game=$1 holder=$2 finish=$3 user key play call
  user=$(uuidgen | tr A-Z a-z); key=$(uuidgen | tr A-Z a-z)
  sql "insert into public.app_users(id,privy_user_id,verified_email) values('$user','did:privy:$user','$user@example.invalid')" >/dev/null
  play=$(sql "select public.chemi_issue_play('$user','$key','$game','changha',false)->>'playId'")
  call=${finish//USER/$user}; call=${call//PLAY/$play}
  local cancel_call="public.chemi_cancel_play('$user','$game','$key')"
  local holder_pid waiter_pid
  if [[ $holder == cancel ]]; then
    holder_sql "$user" "waiter-finish-$play" "$cancel_call" | psql -XAtq -v ON_ERROR_STOP=1 >"$out/holder" 2>&1 &
    holder_pid=$!
    wait_for_lock
    psql -XAtq -c "/* waiter-finish-$play */ select $call" >"$out/waiter" 2>&1 &
    waiter_pid=$!
  else
    holder_sql "$user" "waiter-cancel-$play" "$call" | psql -XAtq -v ON_ERROR_STOP=1 >"$out/holder" 2>&1 &
    holder_pid=$!
    wait_for_lock
    psql -XAtq -c "/* waiter-cancel-$play */ select $cancel_call" >"$out/waiter" 2>&1 &
    waiter_pid=$!
  fi
  wait "$holder_pid" || true
  wait "$waiter_pid" || true
  grep -q WAITER_NEVER_BLOCKED "$out/holder" && fail "$game/$holder-holds: the second request never waited on the member lock, so the two did not overlap: $(cat "$out/holder" "$out/waiter")"
  if grep -qi "deadlock" "$out/holder" "$out/waiter"; then cat "$out/holder" "$out/waiter" >&2; fail "$game/$holder-holds: deadlock"; fi
  local status; status=$(sql "select status from public.chemi_game_plays where id='$play'")
  if [[ $holder == cancel ]]; then
    [[ $status == refunded ]] || fail "$game/cancel-holds: status $status, expected refunded"
    grep -q '"refunded": true' "$out/holder" || fail "$game/cancel-holds: cancel answer: $(cat "$out/holder")"
    grep -q 'CHEMI_INVALID' "$out/waiter" || fail "$game/cancel-holds: the finish after a cancel must be refused: $(cat "$out/waiter")"
  else
    [[ $status == verified ]] || fail "$game/finish-holds: status $status, expected verified"
    grep -q '"score"' "$out/holder" || fail "$game/finish-holds: finish answer: $(cat "$out/holder")"
    grep -q '"refunded": false' "$out/waiter" || fail "$game/finish-holds: the cancel must refund nothing: $(cat "$out/waiter")"
  fi
}

for _ in 1 2 3; do
  for holder in cancel finish; do
    round match "$holder" "public.chemi_match_finish_stages('USER','PLAY',0,'{\"stage\":1}'::jsonb)"
    round run "$holder" "public.chemi_run_finish('USER','PLAY',0,'{}'::jsonb)"
  done
done
echo "finish_cancel_lock_order passed (12 overlapped rounds: match and run, each with the cancel and the finish holding the lock)"
