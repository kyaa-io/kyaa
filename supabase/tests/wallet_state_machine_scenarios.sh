#!/usr/bin/env bash
# Wallet state-machine scenarios the first audit only read from code (docs/state-machines/wallet.md, WALLET-STATE-MACHINE-AUDIT-R2-1213):
#   A. two tabs on the same proof: the same approval twice, approve against reject, in_review against approve, two resubmits, a double submit;
#   B. a step that fails or a connection that is cut in the middle: nothing is left half done, and the retry works;
#   C. the Sunday/Monday and midnight boundaries of the game days and weeks (the real function bodies on a substituted clock).
# Every race uses a start barrier (all sessions sleep until the same instant) so the requests really overlap, and each case checks the end state.
# Disposable clean-chain DB only; the fixture commits (several sessions are needed) and is dropped at the end.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
sql() { psql -XAtq -v ON_ERROR_STOP=1 -c "$1"; }
[[ $(sql 'select current_database()') == byus_clean ]]
out=$(mktemp -d)
cleanup() { psql -Xq -c "drop schema if exists wsm cascade; drop schema if exists wk cascade; drop trigger if exists wsm_inject on public.fan_posts; drop function if exists public.wsm_inject_failure();" >/dev/null 2>&1 || true; rm -rf "$out"; }
trap cleanup EXIT
fail() { echo "wallet_state_machine_scenarios failed: $1" >&2; exit 1; }
expect() { [[ "$2" == "$3" ]] || fail "$1: got $2, expected $3"; }
count_in() { grep -h -o -- "$1" "${@:2}" 2>/dev/null | wc -l | tr -d ' '; }

psql -Xq -v ON_ERROR_STOP=1 -f "$here/wallet_state_machine_scenarios_fixture.sql" >/dev/null
sql "select wsm.world_setup()" >/dev/null
admin1=$(sql "select wsm.w('admin1')"); admin2=$(sql "select wsm.w('admin2')")

# conc STATEMENT... : one session per statement, all sleeping until the same instant. Output of the i-th is $out/r<i>.
conc() {
  local at i=0 s pids=()
  rm -f "$out"/r*
  at=$(sql "select clock_timestamp()+interval '0.7 seconds'")
  for s in "$@"; do
    psql -XAtq -c "select pg_sleep(greatest(0, extract(epoch from ('$at'::timestamptz - clock_timestamp())))); $s" >"$out/r$i" 2>&1 &
    pids+=($!); i=$((i+1))
  done
  wait "${pids[@]}" || true
}
effects() { sql "select status||'|'||revision||'|'||points||'|'||stamps||'|'||titles||'|'||posts||'|'||audits from wsm.proof_effects('$1','$2')"; }

# ---- A1. The same approval sent from six tabs at once: one payout. ----
read -r u sub rev < <(sql "select u||' '||sub||' '||rev from wsm.proof_case()")
args=(); for _ in 1 2 3 4 5 6; do args+=("select public.review_certification_proof('$admin1','$sub',$rev,'approved')"); done
conc "${args[@]}"
expect "A1 first-time answers" "$(count_in '"replayed": false' "$out"/r*)" 1
expect "A1 replayed answers" "$(count_in '"replayed": true' "$out"/r*)" 5
expect "A1 end state (status|revision|points|stamps|titles|posts|audits)" "$(effects "$u" "$sub")" "approved|$((rev+1))|500|1|1|1|1"

# ---- A2. Approve against reject at the same revision, two admins, twelve rounds: exactly one decision wins and the other is refused. ----
approved=0; rejected=0
for round in $(seq 1 12); do
  read -r u sub rev < <(sql "select u||' '||sub||' '||rev from wsm.proof_case()")
  conc "select public.review_certification_proof('$admin1','$sub',$rev,'approved')" \
       "select public.review_certification_proof('$admin2','$sub',$rev,'rejected','not a receipt')"
  wins=$(count_in '"replayed": false' "$out"/r*)
  refused=$(count_in 'REVISION_CONFLICT' "$out"/r*)
  expect "A2 round $round winners" "$wins" 1
  expect "A2 round $round refused" "$refused" 1
  eff=$(effects "$u" "$sub")
  case "$eff" in
    "approved|$((rev+1))|500|1|1|1|1") approved=$((approved+1));;
    "rejected|$((rev+1))|0|0|0|0|0") rejected=$((rejected+1));;
    *) fail "A2 round $round left a mixed state: $eff";;
  esac
done
echo "A2 outcomes over 12 rounds: approved=$approved rejected=$rejected (both end states are clean)"
# A decided proof does not move again, whatever the revision: a rejected one cannot be approved afterwards and pays nothing.
read -r u sub rev < <(sql "select u||' '||sub||' '||rev from wsm.proof_case()")
sql "select public.review_certification_proof('$admin1','$sub',$rev,'rejected','not a receipt')" >/dev/null
r=$(psql -XAtq -c "select public.review_certification_proof('$admin2','$sub',$((rev+1)),'approved')" 2>&1 || true)
[[ "$r" == *INVALID_TRANSITION* ]] || fail "A2 approving a rejected proof must be INVALID_TRANSITION: $r"
expect "A2 rejected stays paid nothing" "$(effects "$u" "$sub")" "rejected|$((rev+1))|0|0|0|0|0"

# ---- A3. in_review against approve at the same revision: one wins; in_review never pays, approved pays once. ----
for round in 1 2 3 4 5 6; do
  read -r u sub rev < <(sql "select u||' '||sub||' '||rev from wsm.proof_case()")
  conc "select public.review_certification_proof('$admin1','$sub',$rev,'in_review')" \
       "select public.review_certification_proof('$admin2','$sub',$rev,'approved')"
  eff=$(effects "$u" "$sub")
  case "$eff" in
    "approved|$((rev+1))|500|1|1|1|1"|"in_review|$((rev+1))|0|0|0|0|0") ;;
    *) fail "A3 round $round: $eff";;
  esac
  expect "A3 round $round one winner" "$(count_in '"replayed": false' "$out"/r*)" 1
done

# ---- A4. A request-changes proof resubmitted from two tabs (the route /api/me/proofs/[id]/resubmit calls resubmit_certification_proof_keyed). ----
phash="array['0123456789abcdef']"; h64() { printf "$1%.0s" {1..64}; }
read -r u sub rev < <(sql "select u||' '||sub||' '||rev from wsm.proof_case()")
sql "select public.review_certification_proof('$admin1','$sub',$rev,'changes_requested','blurry photo')" >/dev/null
rev=$((rev+1))
# two tabs, two request keys, two uploads: one resubmit wins, the other sees the proof already pending
up1=$(sql "select wsm.mkupload('$u')"); up2=$(sql "select wsm.mkupload('$u')")
conc "select public.resubmit_certification_proof_keyed('$u','$sub',gen_random_uuid(),$rev,array['$up1']::uuid[],$phash,'$(h64 c)',false,null)" \
     "select public.resubmit_certification_proof_keyed('$u','$sub',gen_random_uuid(),$rev,array['$up2']::uuid[],$phash,'$(h64 d)',false,null)"
expect "A4 resubmit winners" "$(count_in '"replayed": false' "$out"/r*)" 1
expect "A4 resubmit refused" "$(count_in 'REVISION_CONFLICT' "$out"/r*)" 1
expect "A4 resubmit uploads consumed (first submission + one resubmit)" "$(sql "select count(*) from public.certification_uploads where app_user_id='$u' and consumed_submission_id is not null")" 2
expect "A4 resubmit status" "$(sql "select status||'|'||review_revision from public.certification_submissions where id='$sub'")" "pending|$((rev+1))"
# one tab sending the same resubmit four times (same key): one resubmit, three replays
read -r u sub rev < <(sql "select u||' '||sub||' '||rev from wsm.proof_case()")
sql "select public.review_certification_proof('$admin1','$sub',$rev,'changes_requested','blurry photo')" >/dev/null
rev=$((rev+1)); up1=$(sql "select wsm.mkupload('$u')"); key=$(uuidgen | tr A-Z a-z)
args=(); for _ in 1 2 3 4; do args+=("select public.resubmit_certification_proof_keyed('$u','$sub','$key',$rev,array['$up1']::uuid[],$phash,'$(h64 e)',false,null)"); done
conc "${args[@]}"
expect "A4 same key first-time answers" "$(count_in '"replayed": false' "$out"/r*)" 1
expect "A4 same key replays" "$(count_in '"replayed": true' "$out"/r*)" 3
expect "A4 same key revision" "$(sql "select review_revision from public.certification_submissions where id='$sub'")" "$((rev+1))"

# ---- A5. The submit route (submit_certification_proof_multi): one key sent six times is one row; six keys on one mission leave one open proof. ----
cel=$(sql "select wsm.w('celebrity')")
u=$(sql "select wsm.mkuser()"); sql "select wsm.mkpass('$u')" >/dev/null
up=$(sql "select wsm.mkupload('$u')"); key=$(uuidgen | tr A-Z a-z)
args=(); for _ in 1 2 3 4 5 6; do args+=("select public.submit_certification_proof_multi('$u','$cel','receipt',array['$up']::uuid[],false,false,$phash,'$key','$(h64 a)',false,null)"); done
conc "${args[@]}"
expect "A5 same key rows" "$(sql "select count(*) from public.certification_submissions where app_user_id='$u'")" 1
expect "A5 same key first-time answers" "$(count_in '"replayed": false' "$out"/r*)" 1
u=$(sql "select wsm.mkuser()"); sql "select wsm.mkpass('$u')" >/dev/null
args=(); for _ in 1 2 3 4 5 6; do
  up=$(sql "select wsm.mkupload('$u')")
  args+=("select public.submit_certification_proof_multi('$u','$cel','receipt',array['$up']::uuid[],false,false,$phash,gen_random_uuid(),'$(h64 b)',false,null)")
done
conc "${args[@]}"
expect "A5 six keys open rows" "$(sql "select count(*) from public.certification_submissions where app_user_id='$u' and status in ('pending','in_review','changes_requested')")" 1
expect "A5 six keys refused" "$(count_in 'PROOF_ALREADY_OPEN' "$out"/r*)" 5

# ---- B1. A step in the middle of the approval fails: the whole approval is undone, and the same request works once the cause is gone. ----
psql -Xq -v ON_ERROR_STOP=1 <<'SQL'
create function public.wsm_inject_failure() returns trigger language plpgsql as $$ begin raise exception 'WSM_INJECTED_POST_FAILURE'; end $$;
create trigger wsm_inject before insert on public.fan_posts for each row when (new.source_type = 'certification_submission') execute function public.wsm_inject_failure();
SQL
read -r u sub rev < <(sql "select u||' '||sub||' '||rev from wsm.proof_case()")
before=$(effects "$u" "$sub")
r=$(psql -XAtq -c "select public.review_certification_proof('$admin1','$sub',$rev,'approved')" 2>&1 || true)
[[ "$r" == *WSM_INJECTED_POST_FAILURE* ]] || fail "B1 the injected failure did not stop the approval: $r"
expect "B1 nothing half done after the failed step" "$(effects "$u" "$sub")" "$before"
expect "B1 no stamp slot left behind" "$(sql "select count(*) from public.passport_page_slots s join public.fan_passports p on p.id=s.passport_id where p.app_user_id='$u'")" 0
psql -Xq -c "drop trigger wsm_inject on public.fan_posts; drop function public.wsm_inject_failure();" >/dev/null
sql "select public.review_certification_proof('$admin1','$sub',$rev,'approved')" >/dev/null
expect "B1 the retry pays once" "$(effects "$u" "$sub")" "approved|$((rev+1))|500|1|1|1|1"

# ---- B2. The connection is cut after the writes but before the commit: nothing is kept, and the same request works afterwards. ----
# cut CALL...: run "begin; <statement>; select pg_sleep(60);" in one session, wait until it is really sleeping inside the transaction, then terminate its backend.
cut() {
  local tag="cut-$(uuidgen)" pid i
  psql -XAtq -c "/* $tag */ begin; $1; select pg_sleep(60);" >"$out/cut" 2>&1 &
  for ((i=0;i<500;i++)); do
    pid=$(sql "select pid from pg_stat_activity where datname=current_database() and wait_event='PgSleep' and query like '%$tag%' limit 1")
    [[ -n "$pid" ]] && break; sleep 0.02
  done
  [[ -n "$pid" ]] || fail "cut: the session never reached the pause: $(cat "$out/cut")"
  sql "select pg_terminate_backend($pid)" >/dev/null
  wait $! 2>/dev/null || true
}
read -r u sub rev < <(sql "select u||' '||sub||' '||rev from wsm.proof_case()")
before=$(effects "$u" "$sub")
cut "select public.review_certification_proof('$admin1','$sub',$rev,'approved')"
expect "B2 approval cut before commit" "$(effects "$u" "$sub")" "$before"
sql "select public.review_certification_proof('$admin1','$sub',$rev,'approved')" >/dev/null
expect "B2 approval retried" "$(effects "$u" "$sub")" "approved|$((rev+1))|500|1|1|1|1"

# A ticket exchange cut before the commit: points, tickets and the ad session are untouched, the retry with the same key then spends once.
u=$(sql "select wsm.mkuser()")
sql "select public.group_wallet_post('$u','fan_point',1000,'chemi_reward',gen_random_uuid())" >/dev/null
ad=$(sql "insert into public.group_wallet_ad_sessions(app_user_id,expires_at,shown_at,granted_at) values('$u',clock_timestamp()+interval '10 minutes',clock_timestamp(),clock_timestamp()) returning id")
key=$(uuidgen | tr A-Z a-z)
cut "select public.exchange_owned_group_wallet('$u','$key','group-wallet-v1','ticket',2,'$ad',5)"
expect "B2 exchange cut: points" "$(sql "select public.group_wallet_balance('$u','fan_point')")" 1000
expect "B2 exchange cut: tickets" "$(sql "select public.group_wallet_balance('$u','ticket')")" 0
expect "B2 exchange cut: ad session still open" "$(sql "select consumed_at is null from public.group_wallet_ad_sessions where id='$ad'")" t
sql "select public.exchange_owned_group_wallet('$u','$key','group-wallet-v1','ticket',2,'$ad',5)" >/dev/null
expect "B2 exchange retried: points" "$(sql "select public.group_wallet_balance('$u','fan_point')")" 800
# The answer of a finished exchange is lost (the client retries the same key): the first result comes back and nothing is spent again.
r=$(sql "select public.exchange_owned_group_wallet('$u','$key','group-wallet-v1','ticket',2,'$ad',5)")
[[ "$r" == *'"replayed": true'* ]] || fail "B2 exchange answer lost: second send must be a replay: $r"
expect "B2 exchange replay: points" "$(sql "select public.group_wallet_balance('$u','fan_point')")" 800
expect "B2 exchange replay: tickets" "$(sql "select public.group_wallet_balance('$u','ticket')")" 2

# An extra game play cut before the commit leaves no play and no charge; the same start key then works once, and the lost answer is a replay.
u=$(sql "select wsm.mkuser()")
for _ in 1 2 3; do sql "select public.chemi_issue_play('$u',gen_random_uuid(),'run','changha',false)" >/dev/null; done
price=$(sql "select public.chemi_extra_play_price(0, public.dukjil_kst_date())")
sql "select public.group_wallet_post('$u','fan_point',$price,'chemi_reward',gen_random_uuid())" >/dev/null
key=$(uuidgen | tr A-Z a-z)
cut "select public.chemi_issue_play('$u','$key','run','changha',true,$price)"
expect "B2 extra play cut: plays" "$(sql "select count(*) from public.chemi_game_plays where user_id='$u' and request_key='$key'")" 0
expect "B2 extra play cut: points" "$(sql "select public.group_wallet_balance('$u','fan_point')")" "$price"
sql "select public.chemi_issue_play('$u','$key','run','changha',true,$price)" >/dev/null
r=$(sql "select public.chemi_issue_play('$u','$key','run','changha',true,$price)")
[[ "$r" == *'"replayed": true'* ]] || fail "B2 extra play answer lost: second start must be a replay: $r"
expect "B2 extra play retried: points" "$(sql "select public.group_wallet_balance('$u','fan_point')")" 0

# ---- D. Group raffle (/api/groups/[id]/raffles/... -> group_raffle_dispatch; the worker's process_due_group_raffles draws): entry, cancel and draw from several sessions at once. ----
rowner=$(sql "select wsm.mkuser()")
page=$(sql "insert into public.group_pages(id,kind,name) values(gen_random_uuid(),'hobby','wsm raffle') returning id")
sql "insert into public.group_memberships(page_id,app_user_id,role) values('$page','$rowner','owner')" >/dev/null
raffle_member() { local m; m=$(sql "select wsm.mkuser()"); sql "insert into public.group_memberships(page_id,app_user_id,role) values('$page','$m','member')" >/dev/null; sql "select public.group_wallet_post('$m','ticket',$1,'group_exchange',gen_random_uuid())" >/dev/null; echo "$m"; }
new_raffle() { sql "select (public.group_raffle_dispatch('create','$rowner','$page',null,jsonb_build_object('requestId',gen_random_uuid(),'title','wsm prize','summary','','winnerQuantity',$2,'perUserLimit',$1,'closesAt',clock_timestamp()+interval '1 hour','submissionDays',7,'fulfillmentMethod','physical_shipping')))->>'id'"; }
enter_call() { echo "select public.group_raffle_dispatch('enter','$1','$page','$2',jsonb_build_object('requestId',gen_random_uuid(),'amount',1))"; }
cancel_call() { echo "select public.group_raffle_dispatch('cancel','$rowner','$page','$1',jsonb_build_object('requestId',gen_random_uuid()))"; }
tickets() { sql "select public.group_wallet_balance('$1','ticket')"; }

# D1. Five entries and two cancels by the organizer at once: whatever the order, the member ends with all ten tickets back, once.
m=$(raffle_member 10); r=$(new_raffle 5 1)
conc "$(enter_call "$m" "$r")" "$(enter_call "$m" "$r")" "$(enter_call "$m" "$r")" "$(enter_call "$m" "$r")" "$(enter_call "$m" "$r")" "$(cancel_call "$r")" "$(cancel_call "$r")"
expect "D1 raffle cancelled" "$(sql "select cancelled_at is not null from public.group_raffles where id='$r'")" t
expect "D1 tickets after the race (no entry kept, none refunded twice)" "$(tickets "$m")" 10
# D2. Six cancels with different request keys against a raffle with three entries: refunded once.
m=$(raffle_member 10); r=$(new_raffle 5 1)
for _ in 1 2 3; do sql "$(enter_call "$m" "$r")" >/dev/null; done
expect "D2 tickets while entered" "$(tickets "$m")" 7
conc "$(cancel_call "$r")" "$(cancel_call "$r")" "$(cancel_call "$r")" "$(cancel_call "$r")" "$(cancel_call "$r")" "$(cancel_call "$r")"
expect "D2 tickets refunded once" "$(tickets "$m")" 10
# D3. Draw: four members enter once each, two prizes. The deadline passes; the worker runs four times and the function is called four times directly, all at once.
declare -a rm_; for i in 1 2 3 4; do rm_[$i]=$(raffle_member 5); done
r=$(new_raffle 5 2)
for i in 1 2 3 4; do sql "$(enter_call "${rm_[$i]}" "$r")" >/dev/null; done
sql "update public.group_raffles set opens_at=clock_timestamp()-interval '2 hours',closes_at=clock_timestamp()-interval '1 hour' where id='$r'" >/dev/null
r2=$(sql "select closes_at from public.group_raffles where id='$r'")
conc "select public.process_due_group_raffles()" "select public.process_due_group_raffles()" "select public.process_due_group_raffles()" "select public.process_due_group_raffles()" \
     "select public.group_raffle_advance('$r')" "select public.group_raffle_advance('$r')" "select public.group_raffle_advance('$r')" "select public.group_raffle_advance('$r')"
expect "D3 candidates snapshotted once" "$(sql "select count(*) from public.group_raffle_candidates where raffle_id='$r'")" 4
expect "D3 winners (two prizes)" "$(sql "select count(*) from public.group_raffle_winners where raffle_id='$r' and status<>'expired'")" 2
hash1=$(sql "select seed_hash from public.group_raffles where id='$r'")
sql "select public.group_raffle_advance('$r')" >/dev/null
expect "D3 a later run does not draw again" "$(sql "select seed_hash from public.group_raffles where id='$r'")" "$hash1"
expect "D3 one 'won' notification per winner" "$(sql "select count(*) from public.fan_notifications n join public.group_raffle_winners w on w.app_user_id=n.app_user_id and w.raffle_id='$r' where n.kind='group_raffle_won'")" 2
# What each member sees afterwards (the detail answer of the raffle screen): the two winners see their own status, the other two see nothing.
mine() { local i out=""; for i in 1 2 3 4; do out+="$(sql "select coalesce(public.group_raffle_dispatch('detail','${rm_[$i]}','$page','$r')->'winner'->>'status','-')")," ; done; echo "$out" | tr ',' '\n' | grep -v '^$' | sort | uniq -c | awk '{printf "%s:%s ", $2, $1}'; }
expect "D3 what the four members see (information_required:2 -:2)" "$(mine)" "-:2 information_required:2 "
# D4. After the deadline an entry is refused and costs nothing.
loser=$(sql "select app_user_id from public.group_raffle_candidates where raffle_id='$r' and app_user_id not in (select app_user_id from public.group_raffle_winners where raffle_id='$r') limit 1")
before=$(tickets "$loser")
res=$(psql -XAtq -c "$(enter_call "$loser" "$r")" 2>&1 || true)
[[ "$res" == *GROUP_RAFFLE_CLOSED* ]] || fail "D4 an entry after the deadline must be GROUP_RAFFLE_CLOSED: $res"
expect "D4 closed entry costs nothing" "$(tickets "$loser")" "$before"
# D5. Both winners miss the submit deadline; four worker runs at once fill the two places once (not four), with the two who were not drawn.
sql "update public.group_raffle_winners set submit_by=clock_timestamp()-interval '1 minute' where raffle_id='$r' and status='information_required'" >/dev/null
conc "select public.process_due_group_raffles()" "select public.process_due_group_raffles()" "select public.process_due_group_raffles()" "select public.process_due_group_raffles()"
expect "D5 expired" "$(sql "select count(*) from public.group_raffle_winners where raffle_id='$r' and status='expired'")" 2
expect "D5 active replacements" "$(sql "select count(*) from public.group_raffle_winners where raffle_id='$r' and status<>'expired'")" 2
expect "D5 what the four members see now (expired:2 information_required:2)" "$(mine)" "expired:2 information_required:2 "
expect "D5 nobody wins twice" "$(sql "select count(distinct app_user_id) from public.group_raffle_winners where raffle_id='$r'")" 4

# ---- C. Boundaries. The day and week of a game are read from the clock inside the function bodies, and a test cannot move the server clock.
# So the real bodies are copied into schema wk with now() and clock_timestamp() replaced by a settable clock (wk.now), and every call to a sibling chemi function goes to its copy.
psql -Xq -v ON_ERROR_STOP=1 -f "$here/wallet_state_machine_scenarios_clock.sql" >/dev/null
run_at() { psql -XAtq -v ON_ERROR_STOP=1 -c "set wk.now = '$1'; $2"; }
u=$(sql "select wsm.mkuser()")
wk_week() { sql "select coalesce(string_agg(week_start::text||':'||best_score,',' order by week_start),'-') from public.chemi_game_weeks where user_id='$u' and game='run'"; }
issue() { run_at "$1" "select (wk.chemi_issue_play('$u',gen_random_uuid(),'run','changha',false)->>'playId')"; }

# Sunday 2026-12-13 23:59:50 KST: three free plays are the day's limit; a fourth free one is refused.
for i in 1 2 3; do p[$i]=$(issue '2026-12-13 23:59:50+09'); done
r=$(psql -XAtq -c "set wk.now='2026-12-13 23:59:51+09'; select wk.chemi_issue_play('$u',gen_random_uuid(),'run','changha',false)" 2>&1 || true)
[[ "$r" == *CHEMI_LIMIT* ]] || fail "C Sunday 23:59:51: a fourth free play must be CHEMI_LIMIT: $r"
# A play issued Sunday and finished at 23:59:59 counts in the week of Sunday (week starting Monday 2026-12-07)...
run_at '2026-12-13 23:59:59+09' "select wk.chemi_run_finish('$u','${p[1]}',100,'{}'::jsonb)" >/dev/null
expect "C finish Sunday 23:59:59 goes to the old week" "$(wk_week)" "2026-12-07:100"
# ...and one issued on Sunday but finished at Monday 00:00:00 counts in the new week (the score belongs to when it is handed in).
run_at '2026-12-14 00:00:00+09' "select wk.chemi_run_finish('$u','${p[2]}',250,'{}'::jsonb)" >/dev/null
expect "C finish Monday 00:00:00 opens the new week" "$(wk_week)" "2026-12-07:100,2026-12-14:250"
# The ranking is the week of the moment it is read: Sunday 23:59:59 shows the old week, Monday 00:00:00 starts empty for others and shows the new score.
expect "C ranking Sunday 23:59:59" "$(run_at '2026-12-13 23:59:59+09' "select jsonb_path_query_array(wk.chemi_run_ranking('$u',null),'\$[*].score')")" "[100]"
expect "C ranking Monday 00:00:00" "$(run_at '2026-12-14 00:00:00+09' "select jsonb_path_query_array(wk.chemi_run_ranking('$u',null),'\$[*].score')")" "[250]"
# Monday's first visit shows last week's result once (the Duolingo-style league result of K-3ef6af), then never again.
expect "C Monday lobby shows last week's result once" "$(run_at '2026-12-14 00:00:01+09' "select wk.chemi_run_lobby('$u',null)->'previous'")" '{"place": 1, "score": 100}'
expect "C Monday lobby does not show it twice" "$(run_at '2026-12-14 00:00:02+09' "select wk.chemi_run_lobby('$u',null)->'previous'")" "null"
# The day also turns at midnight: the three Sunday free plays do not count against Monday.
run_at '2026-12-14 00:00:03+09' "select wk.chemi_issue_play('$u',gen_random_uuid(),'run','changha',false)" >/dev/null
expect "C Monday free plays (Sunday: 3, Monday: 1)" "$(sql "select string_agg(kst_date::text||':'||n,',' order by kst_date) from (select kst_date,count(*) n from public.chemi_game_plays where user_id='$u' and slot_kind='free' and status<>'refunded' group by 1) x")" "2026-12-13:3,2026-12-14:1"

echo "wallet_state_machine_scenarios passed"
