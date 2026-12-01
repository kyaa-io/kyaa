#!/usr/bin/env bash
# The home fan list the server puts in the page keeps the block rules of the real SQL. On the disposable replay database:
#   BYUS_CLEAN_DB_SHELL_ASSERTION_FILE=supabase/tests/home_fan_seed_blocks.sh TMPDIR=/tmp scripts/verify-clean-migration-chain.sh
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

psql -X -q -v ON_ERROR_STOP=1 <<'SQL'
begin;
set local session_replication_role = replica;
insert into public.celebrities(id, slug, status, image_url, published_at, roles, primary_role)
  values ('fa5eed00-0000-4000-8000-0000000000c1', 'seed-blocks', 'published', '/x.webp', now(), '{creator}', 'creator');
insert into public.celebrity_localizations(celebrity_id, locale, name, summary, image_alt)
  values ('fa5eed00-0000-4000-8000-0000000000c1', 'ko', 'seed', 's', 'a');
insert into public.app_users(id, privy_user_id, verified_email)
  select ('fa5eed00-0000-4000-8000-00000000000' || n)::uuid, 'did:privy:seed-' || n, 'seed-fan-' || n || '@example.test' from generate_series(1, 4) n;
insert into public.user_profiles(app_user_id, nickname, nickname_normalized)
  select ('fa5eed00-0000-4000-8000-00000000000' || n)::uuid, 'seed-fan-' || n, 'seed-fan-' || n from generate_series(1, 4) n;
-- Stamps: fan 2 has the most, then 3, 4 and 1.
do $$
declare fan integer; total integer; pass uuid; sid uuid; i integer; u uuid; c uuid := 'fa5eed00-0000-4000-8000-0000000000c1';
begin
  for fan, total in select * from (values (1, 1), (2, 4), (3, 3), (4, 2)) v(fan, total) loop
    u := ('fa5eed00-0000-4000-8000-00000000000' || fan)::uuid;
    insert into public.fan_passports(app_user_id, celebrity_id, quiz_pass_id, fan_action_outbox_id, issued_at)
      values (u, c, extensions.gen_random_uuid(), extensions.gen_random_uuid(), now() - interval '30 days') returning id into pass;
    for i in 1..total loop
      insert into public.community_stamps(app_user_id, celebrity_id, kind, source_key, onchain_hold_reason, onchain_held_at, issued_at)
        values (u, c, 'comment', 'seed:' || fan || ':' || i, 'PENDING_ENQUEUE', now(), now() - interval '10 days') returning id into sid;
      insert into public.passport_page_slots(passport_id, page_no, slot_no, stamp_id, assigned_at) values (pass, 1, i, sid, now());
    end loop;
  end loop;
end $$;
-- Fan 1 blocked fan 2; fan 3 blocked fan 1.
insert into public.user_blocks(app_user_id, blocked_app_user_id) values
  ('fa5eed00-0000-4000-8000-000000000001', 'fa5eed00-0000-4000-8000-000000000002'),
  ('fa5eed00-0000-4000-8000-000000000003', 'fa5eed00-0000-4000-8000-000000000001');
commit;
do $$ begin
  delete from public.home_ranking_builds;
  delete from public.home_ranking_kind_builds;
  delete from public.home_ranking_daily;
  delete from public.home_ranking_build_failures;
  if public.ensure_home_rankings() ->> 'built' <> 'true' then raise exception 'FAIL ranking build did not run'; end if;
end $$;
SQL

cd "$ROOT_DIR/apps/web"
HOME_SEED_DB=1 npx vitest run server/rankings/home-fan-seed.db.test.ts
echo "PASS HOME_SEED blocked fans are not in the server-read list"
