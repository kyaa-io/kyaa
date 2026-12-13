#!/usr/bin/env bash
# A finish and a cancel of the same play must not deadlock (WALLET-STATE-MACHINE-AUDIT-1213).
# chemi_match_finish_stages used to lock the play row before the member lock, while chemi_cancel_play locks the member first.
# The cancel side is held open on purpose (member lock taken, then a pause), so the old order fails every time instead of once in a while.
# Disposable clean-chain DB only, like reward_race.sh.
set -euo pipefail
sql() { psql -XAtq -v ON_ERROR_STOP=1 -c "$1"; }
[[ $(sql 'select current_database()') == byus_clean ]]
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
fail() { echo "finish_cancel_lock_order failed: $1" >&2; exit 1; }

# $1 game, $2 the finish call with USER and PLAY placeholders.
round() {
  local game=$1 finish=$2 user key play call
  user=$(uuidgen | tr A-Z a-z); key=$(uuidgen | tr A-Z a-z)
  sql "insert into public.app_users(id,privy_user_id,verified_email) values('$user','did:privy:$user','$user@example.invalid')" >/dev/null
  play=$(sql "select public.chemi_issue_play('$user','$key','$game','changha',false)->>'playId'")
  call=${finish//USER/$user}; call=${call//PLAY/$play}
  # Cancel side: the member lock first, a pause, then the real cancel (its row lock comes second, as in production).
  psql -XAtq -c "begin; select public.chemi_lock_user('$user',true); select pg_sleep(2); select public.chemi_cancel_play('$user','$game','$key'); commit;" >"$out/cancel" 2>&1 &
  local cancel_pid=$!
  sleep 0.5
  psql -XAtq -c "select $call" >"$out/finish" 2>&1 &
  local finish_pid=$!
  wait "$cancel_pid" || true
  wait "$finish_pid" || true
  if grep -qi "deadlock" "$out/cancel" "$out/finish"; then cat "$out/cancel" "$out/finish" >&2; fail "$game deadlock"; fi
  local status; status=$(sql "select status from public.chemi_game_plays where id='$play'")
  if [[ $status == refunded ]]; then
    grep -q '"refunded": true' "$out/cancel" || fail "$game refunded play without a refunded answer: $(cat "$out/cancel")"
    grep -q 'CHEMI_INVALID' "$out/finish" || fail "$game finish after a cancel must be refused: $(cat "$out/finish")"
  elif [[ $status == verified ]]; then
    grep -q '"refunded": false' "$out/cancel" || fail "$game verified play was refunded: $(cat "$out/cancel")"
    grep -q '"score"' "$out/finish" || fail "$game verified play without a finish answer: $(cat "$out/finish")"
  else
    fail "$game unexpected status $status"
  fi
}

for _ in 1 2 3; do
  round match "public.chemi_match_finish_stages('USER','PLAY',0,'{\"stage\":1}'::jsonb)"
  round run "public.chemi_run_finish('USER','PLAY',0,'{}'::jsonb)"
done
echo "finish_cancel_lock_order passed"
