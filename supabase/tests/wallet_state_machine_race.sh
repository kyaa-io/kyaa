#!/usr/bin/env bash
# Wallet state-machine invariants under concurrent requests (docs/state-machines/wallet.md, WALLET-STATE-MACHINE-AUDIT-1213).
# Each case starts the same request from several sessions at once and checks what is left: one effect, a balance that matches the ledger, never below zero.
# Disposable clean-chain DB only (the scripts/verify-clean-migration-chain.sh shape, like chemi/reward_race.sh).
set -euo pipefail
sql() { psql -XAtq -v ON_ERROR_STOP=1 -c "$1"; }
[[ $(sql 'select current_database()') == byus_clean ]]
fail() { echo "wallet_state_machine_race failed: $1" >&2; exit 1; }
expect() { [[ "$2" == "$3" ]] || fail "$1: got $2, expected $3"; }
member() { local u; u=$(uuidgen | tr A-Z a-z); sql "insert into public.app_users(id,privy_user_id,verified_email) values('$u','did:privy:$u','$u@example.invalid')" >/dev/null; echo "$u"; }
fund() { sql "select public.group_wallet_post('$1','fan_point',$2,'chemi_reward',gen_random_uuid())" >/dev/null; }
points() { sql "select public.group_wallet_balance('$1','fan_point')"; }
ledger() { sql "select coalesce(sum(amount),0) from public.mobile_fan_economy_ledger where app_user_id='$1' and asset='fan_point'"; }
ad_session() { sql "insert into public.group_wallet_ad_sessions(app_user_id,expires_at,shown_at,granted_at) values('$1',clock_timestamp()+interval '10 minutes',clock_timestamp(),clock_timestamp()) returning id"; }
# $1 how many sessions, then the statement
race() { local n=$1 i; shift; for ((i=0;i<n;i++)); do (psql -XAtq -c "$1" >/dev/null 2>&1 || true) & done; wait; }

psql -Xq -v ON_ERROR_STOP=1 <<'SQL'
update public.group_wallet_release set enabled=true,write_fenced=false,legacy_writers_verified=true,
  migration_evidence_sha256=repeat('a',64),rewards_start_on=current_date;
SQL

# 1. Debits can never overdraw: ten 100-point debits against 300 points leave exactly three.
u=$(member); fund "$u" 300
race 10 "select public.group_wallet_post('$u','fan_point',-100,'chemi_game_extra',gen_random_uuid())"
expect "overdraft" "$(points "$u")" 0
expect "overdraft ledger" "$(ledger "$u")" 0
expect "overdraft rows" "$(sql "select count(*) from public.mobile_fan_economy_ledger where app_user_id='$u' and amount<0")" 3

# 2. The same exchange request eight times is one exchange.
u=$(member); fund "$u" 1000; ad=$(ad_session "$u"); key=$(uuidgen | tr A-Z a-z)
race 8 "select public.exchange_owned_group_wallet('$u','$key','group-wallet-v1','ticket',2,'$ad',5)"
expect "exchange same key points" "$(points "$u")" 800
expect "exchange same key tickets" "$(sql "select public.group_wallet_balance('$u','ticket')")" 2
expect "exchange same key receipts" "$(sql "select count(*) from public.group_wallet_receipts where app_user_id='$u'")" 1

# 3. One ad session pays for one exchange, whatever request keys arrive with it.
u=$(member); fund "$u" 5000; ad=$(ad_session "$u")
race 8 "select public.exchange_owned_group_wallet('$u',gen_random_uuid(),'group-wallet-v1','ticket',1,'$ad',5)"
expect "one session tickets" "$(sql "select public.group_wallet_balance('$u','ticket')")" 1
expect "one session spent" "$(sql "select count(*) from public.group_wallet_ad_sessions where app_user_id='$u' and consumed_at is not null")" 1

# 4. Free plays: twelve starts with different keys leave exactly the free count; extra plays with the money for one leave one.
u=$(member)
free=$(sql "select public.chemi_free_plays('$u')")
race 12 "select public.chemi_issue_play('$u',gen_random_uuid(),'match','changha',false)"
expect "free plays" "$(sql "select count(*) from public.chemi_game_plays where user_id='$u' and slot_kind='free' and status<>'refunded'")" "$free"
price=$(sql "select public.chemi_extra_play_price(0, public.dukjil_kst_date())")
fund "$u" "$price"
race 8 "select public.chemi_issue_play('$u',gen_random_uuid(),'match','changha',true,$price)"
expect "extra plays" "$(sql "select count(*) from public.chemi_game_plays where user_id='$u' and slot_kind='extra' and status<>'refunded'")" 1
expect "extra plays points" "$(points "$u")" 0
expect "extra plays ledger" "$(ledger "$u")" 0

# 5. Eight cancels of one extra play refund it once.
u=$(member); fund "$u" 100
race 12 "select public.chemi_issue_play('$u',gen_random_uuid(),'run','changha',false)"
price=$(sql "select public.chemi_extra_play_price(0, public.dukjil_kst_date())")
key=$(uuidgen | tr A-Z a-z)
sql "select public.chemi_issue_play('$u','$key','run','changha',true,$price)" >/dev/null
race 8 "select public.chemi_cancel_play('$u','run','$key')"
expect "cancel refunds once" "$(points "$u")" 100
expect "cancel refund rows" "$(sql "select count(*) from public.mobile_fan_economy_ledger where app_user_id='$u' and source_type='chemi_game_refund'")" 1

# 6. A date reading opened eight times at once is charged once.
u=$(member); fund "$u" 100
price=$(sql "select public.chemi_date_reading_price()")
race 8 "select public.chemi_point_date('$u','dosa',(public.dukjil_kst_date()+7),'{\"locked\":false}'::jsonb,'t')"
expect "date reading charged once" "$(points "$u")" "$((100 - price))"
expect "date reading rows" "$(sql "select count(*) from public.chemi_readings where user_id='$u'")" 1

# 7. Paid points: the same notification many times, in both orders, nets the same.
u=$(member); order=$(sql "select public.chemi_open_point_order('$u')")
race 6 "select public.chemi_settle_point_order('$u','$order','dev_points_100',1000,'DONE')"
expect "topup once" "$(sql "select paid_points from public.chemi_point_balances('$u')")" 100
race 6 "select public.chemi_settle_point_order('$u','$order','dev_points_100',1000,'CANCELED')"
race 6 "select public.chemi_settle_point_order('$u','$order','dev_points_100',1000,'DONE')"
expect "topup cancelled once" "$(sql "select paid_points from public.chemi_point_balances('$u')")" 0

# 8. A member's signup-event entry is one entry however many times it is sent.
u=$(member)
race 8 "select public.enter_signup_raffle('$u',now()-interval '1 day',now()+interval '1 day')"
expect "signup entry" "$(sql "select count(*) from public.signup_raffle_entries where app_user_id='$u'")" 1

echo "wallet_state_machine_race passed"
