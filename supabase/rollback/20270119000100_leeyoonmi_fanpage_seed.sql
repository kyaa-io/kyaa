-- Rollback of 20270119000100_leeyoonmi_fanpage_seed.sql: the page is taken off the site, not deleted. Notices, quiz,
-- calendar entries, brand clicks and any fan activity stay in the database under the archived page.
-- Deleting rows is not offered: fan records may point at them once the page has been public.
begin;
update public.celebrities set status = 'draft' where slug = 'leeyoonmi' and status = 'published';
update public.group_pages g set status = 'hidden' from public.celebrities c where g.celebrity_id = c.id and c.slug = 'leeyoonmi';
update public.creator_brands b set status = 'draft', updated_at = clock_timestamp() from public.celebrities c where b.celebrity_id = c.id and c.slug = 'leeyoonmi';
delete from public.creator_commerce_settings s using public.celebrities c where s.celebrity_id = c.id and c.slug = 'leeyoonmi';
commit;
