-- FB-1130-SMALL-HIDE-R3: turn the kyaa official mark off for the two creators whose contract / identity check is not finished (Elle, Aya).
-- Uses celebrities.official_mark (20270116180000), which only hides the mark on the directory card and page head. The fan-made chip, home lists and 덕질 points do not change.
-- Idempotent and slug-based: a slug that does not exist in this database changes nothing, and a second run updates no row.
-- Rollback: supabase/rollback/20270116182000_elle_aya_official_mark_off.sql.
begin;
set local lock_timeout = '5s';

update public.celebrities
   set official_mark = false
 where slug in ('elle', 'aya')
   and official_mark is distinct from false;

commit;
