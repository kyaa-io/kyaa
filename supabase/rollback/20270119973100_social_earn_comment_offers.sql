-- Rollback of 20270119973100_social_earn_comment_offers.sql (web first: without the read the comment list answers no `earn` and the
-- screen draws no comment heart or reply +1 for a signed-in member).
begin;
drop function if exists public.read_social_earn_comment_offers(uuid, uuid[]);
notify pgrst, 'reload schema';
commit;
