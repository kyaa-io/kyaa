-- Rollback of 20270117600100_view_room_earn.sql (web first: /api/me/dukjil/view-earn and the chat send call this function).
-- Rows already paid stay.
begin;
drop function public.record_view_room_earn(uuid, text, uuid);
notify pgrst, 'reload schema';
commit;
