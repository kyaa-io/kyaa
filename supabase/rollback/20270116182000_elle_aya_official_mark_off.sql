-- Rollback of 20270116182000_elle_aya_official_mark_off.sql: puts the official mark back for Elle and Aya.
begin;
update public.celebrities set official_mark = true where slug in ('elle', 'aya') and official_mark is distinct from true;
commit;
