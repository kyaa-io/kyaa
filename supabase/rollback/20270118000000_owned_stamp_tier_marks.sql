-- Undo 20270118000000. The screens then show the records without the tier marks.
begin;
set local lock_timeout = '5s';
drop function public.read_owned_stamp_tier_marks(uuid, text);
notify pgrst, 'reload schema';
commit;
