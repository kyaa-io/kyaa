#!/usr/bin/env bash
# The home gallery mix checks only the picked photos (20270118200000). On the disposable replay database:
#   BYUS_CLEAN_DB_SHELL_ASSERTION_FILE=supabase/tests/home_gallery_mix_selected.sh TMPDIR=/tmp scripts/verify-clean-migration-chain.sh
set -euo pipefail
# Reuse the photo fixtures and the existing public-only checks (they already read the mix).
source "$(dirname "${BASH_SOURCE[0]}")/home_gallery_post_photos.sh"
MIX_MIGRATION="$ROOT_DIR/supabase/migrations/20270118200000_home_gallery_mix_selected_candidates.sql"
MIX_ROLLBACK="$ROOT_DIR/supabase/rollback/20270118200000_home_gallery_mix_selected_candidates.sql"
# Every locale, group flag and two page positions of the mix, as one text.
all_pages() { q "select string_agg(public.read_home_gallery_mix(l::public.content_locale, g, n, o)::text, E'\n' order by l, g, n, o)
  from unnest(array['ko','en']) l, unnest(array[false,true]) g, unnest(array[2,24]) n, unnest(array[0,2]) o"; }
acl() { q "select pg_get_userbyid(proowner)||' '||coalesce(proacl::text,'default')||' '||prosecdef||' '||provolatile::text||' '||array_to_string(proconfig,',')
  from pg_proc where proname='home_media_photo_candidates'"; }

run <<SQL
create schema if not exists r8test;
create or replace function r8test.same_as_full_read(p_state text) returns void language plpgsql as \$\$
declare narrowed text; full_read text; d text;
begin
  select string_agg(public.read_home_gallery_mix(l::public.content_locale, g, n, o)::text, '|' order by l, g, n, o) into narrowed
    from unnest(array['ko','en']) l, unnest(array[false,true]) g, unnest(array[2,24]) n, unnest(array[0,2]) o;
  d := pg_get_functiondef('public.read_home_gallery_mix(public.content_locale,boolean,integer,integer)'::regprocedure);
  if strpos(d, 'p_include_groups,true) u') = 0 then raise exception 'mix does not ask for the picked candidates'; end if;
  -- The same mix reading every candidate, as before this migration; undone by the error below.
  begin
    execute replace(d, 'p_include_groups,true) u', 'p_include_groups) u');
    select string_agg(public.read_home_gallery_mix(l::public.content_locale, g, n, o)::text, '|' order by l, g, n, o) into full_read
      from unnest(array['ko','en']) l, unnest(array[false,true]) g, unnest(array[2,24]) n, unnest(array[0,2]) o;
    raise exception using errcode = 'P0099';
  exception when sqlstate 'P0099' then null;
  end;
  if narrowed is distinct from full_read then raise exception 'mix differs from the full read: %', p_state; end if;
end \$\$;
SQL
state() { run -c "select r8test.same_as_full_read('$1')"; pass MIX "same as the full read: $1"; }

ids="$(q "select string_agg(id, ' ' order by id) from public.home_media_photo_candidates('ko',true)")"
count="$(wc -w <<<"$ids" | tr -d ' ')"
for kind in "official" "fan:" "group:"; do
  case "$kind" in official) grep -Eq "(^| )[0-9a-f-]{36}:[0-9]+" <<<"$ids" ;; *) grep -q "$kind" <<<"$ids" ;; esac || { echo "FAIL fixture lacks $kind: $ids" >&2; exit 1; }
done
pass MIX "fixtures hold official, fan and group candidates ($count)"
state 'everything picked'
select_only() { run -c "update public.home_gallery_curation set home_selected = false"; [[ -z "${1:-}" ]] || run -c "update public.home_gallery_curation set home_selected = true, hidden = false, home_hidden = false where photo_id = '$1'"; }
for id in $ids; do select_only "$id"; state "only ${id%%:*} ${id##*:}"
  eq "$(q "select jsonb_array_length(public.read_home_gallery_mix('ko',true,24)->'items')")" 1 "MIX one pick is shown ($id)"; done
select_only; state 'nothing picked'
eq "$(q "select count(*) from public.home_media_photo_candidates('ko',true,true)")" 0 'MIX no pick, no candidate'
run -c "update public.home_gallery_curation set home_selected = true"
run -c "update public.home_gallery_curation set hidden = true where photo_id like 'fan:%'"; state 'a hidden pick'
run -c "update public.home_gallery_curation set hidden = false"
run -c "update public.home_gallery_curation set home_hidden = true where photo_id like 'group:%'"; state 'a pick hidden from the home'
run -c "update public.home_gallery_curation set home_hidden = false"

# The admin list still reads every candidate through the default.
eq "$(q "select count(*) from public.admin_home_media_candidates('photo',true)")" "$count" 'MIX admin list keeps every candidate'

# With one fan photo picked, the content access check runs for that photo only (plus the notices' own images: none are picked).
fan_id="$(tr ' ' '\n' <<<"$ids" | grep '^fan:' | head -1)"; select_only "$fan_id"
checks() { psql -X -Atq -v ON_ERROR_STOP=1 <<'SQL'
begin;
set local track_functions = 'all';
select 1 where public.read_home_gallery_mix('ko',true,24) is null;
select coalesce(sum(calls),0) from pg_stat_xact_user_functions where funcname = 'home_gallery_public_content_asset';
rollback;
SQL
}
narrow_checks="$(checks)"
eq "$narrow_checks" 1 'MIX one pick, one access check'
run -c "update public.home_gallery_curation set home_selected = true"

for role in anon authenticated service_role; do
  expect_fail MIX 'permission denied' "set role $role; select * from public.home_media_photo_candidates('ko',false,true)"
done
eq "$(q "select count(*) from pg_proc where proname='home_media_photo_candidates'")" 1 'MIX one candidate function'
after_acl="$(acl)"; after_pages="$(all_pages)"
run -f "$MIX_ROLLBACK"
eq "$(q "select pg_get_function_identity_arguments(oid) from pg_proc where proname='home_media_photo_candidates'")" 'p_locale content_locale, p_include_groups boolean' 'MIX rollback restores two arguments'
eq "$(q "select (prosrc not like '%p_only_selected%')::text from pg_proc where proname='home_media_photo_candidates'")" true 'MIX rollback removes the guards'
eq "$(acl)" "$after_acl" 'MIX rollback keeps owner, grants and function settings'
eq "$(all_pages)" "$after_pages" 'MIX rollback answers the same'
run -f "$MIX_MIGRATION"
eq "$(acl)" "$after_acl" 'MIX reapply keeps owner, grants and function settings'
eq "$(all_pages)" "$after_pages" 'MIX reapply answers the same'
echo "PASS home gallery mix reads only the picked candidates ($after_acl)"
