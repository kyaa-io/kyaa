-- Rollback of 20270120579000_kpex_quiz.sql. A quiz that was ever published is immutable, so it stays (unreachable while the page is hidden);
-- an unpublished one is removed. The public switch goes back to its previous definition.
begin;
delete from public.celebrity_quizzes where id='b7c1a0e2-4b1f-4c55-9d3e-7a2f10c4e001' and ever_published_at is null;
create or replace function public.set_kpex_fanpage_public(p_public boolean) returns void
language plpgsql security definer set search_path='' as $$
declare v_creator uuid;
begin
  if p_public is null then raise exception 'KPEX_PUBLIC_FLAG_REQUIRED'; end if;
  select id into v_creator from public.celebrities where slug='kpex' for update;
  if v_creator is null then raise exception 'KPEX_NOT_FOUND'; end if;
  if p_public then
    update public.celebrities set status='published',published_at=now() where id=v_creator and status<>'published';
    update public.celebrity_notices set publication_status='published',published_at=coalesce(published_at,now()),ever_published_at=coalesce(ever_published_at,now())
      where celebrity_id=v_creator and publication_status<>'published' and archived_at is null;
  else
    update public.celebrity_notices set publication_status='draft',published_at=null where celebrity_id=v_creator and publication_status='published' and archived_at is null;
    update public.celebrities set status='draft',published_at=null where id=v_creator and status<>'draft';
  end if;
end $$;
revoke all on function public.set_kpex_fanpage_public(boolean) from public,anon,authenticated,service_role;
commit;
