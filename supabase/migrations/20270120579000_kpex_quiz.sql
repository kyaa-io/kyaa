-- KPEX-FANPAGE-LEADFORM-MAP-1229: the three-question Korea quiz inside KPEX's fan verification (plan KPEX-FANPAGE-PLAN-1223 §6).
-- It is only reachable from the verification flow and only while the page is public: set_kpex_fanpage_public(true) publishes it.
-- A published quiz version can never go back to published after a draft, so hiding the page leaves the quiz as it is
-- (start_owned_quiz_attempt already refuses a creator that is not published).
-- Rollback: supabase/rollback/20270120579000_kpex_quiz.sql.
begin;
set local lock_timeout = '5s';

do $seed$
declare v_creator uuid; v_quiz uuid := 'b7c1a0e2-4b1f-4c55-9d3e-7a2f10c4e001';
begin
  select id into v_creator from public.celebrities where slug='kpex';
  if v_creator is null or exists(select 1 from public.celebrity_quizzes where celebrity_id=v_creator) then return; end if;
  insert into public.celebrity_quizzes(id,celebrity_id,version) values(v_quiz,v_creator,1);
  insert into public.celebrity_quiz_questions(id,quiz_id,position,prompt_ko,prompt_en) values
    ('b7c1a0e2-4b1f-4c55-9d3e-7a2f10c4e101',v_quiz,1,'한글을 만든 왕은 누구일까요?','Who created Hangul, the Korean alphabet?'),
    ('b7c1a0e2-4b1f-4c55-9d3e-7a2f10c4e102',v_quiz,2,'김치의 주재료로 가장 많이 쓰는 채소는?','Which vegetable is most used to make kimchi?'),
    ('b7c1a0e2-4b1f-4c55-9d3e-7a2f10c4e103',v_quiz,3,'한국의 수도는 어디일까요?','What is the capital of South Korea?');
  insert into public.celebrity_quiz_options(question_id,position,label_ko,label_en,is_correct) values
    ('b7c1a0e2-4b1f-4c55-9d3e-7a2f10c4e101',1,'태조','King Taejo',false),
    ('b7c1a0e2-4b1f-4c55-9d3e-7a2f10c4e101',2,'세종대왕','King Sejong',true),
    ('b7c1a0e2-4b1f-4c55-9d3e-7a2f10c4e101',3,'정조','King Jeongjo',false),
    ('b7c1a0e2-4b1f-4c55-9d3e-7a2f10c4e102',1,'배추','Napa cabbage',true),
    ('b7c1a0e2-4b1f-4c55-9d3e-7a2f10c4e102',2,'감자','Potato',false),
    ('b7c1a0e2-4b1f-4c55-9d3e-7a2f10c4e102',3,'당근','Carrot',false),
    ('b7c1a0e2-4b1f-4c55-9d3e-7a2f10c4e103',1,'부산','Busan',false),
    ('b7c1a0e2-4b1f-4c55-9d3e-7a2f10c4e103',2,'제주','Jeju',false),
    ('b7c1a0e2-4b1f-4c55-9d3e-7a2f10c4e103',3,'서울','Seoul',true);
  -- DEV already shows the page: publish now. Production keeps it as a draft until the public switch.
  update public.celebrity_quizzes set status='published' where id=v_quiz
    and exists(select 1 from public.celebrities where id=v_creator and status='published');
end
$seed$;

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
    update public.celebrity_quizzes set status='published' where celebrity_id=v_creator and status='draft' and ever_published_at is null;
  else
    update public.celebrity_notices set publication_status='draft',published_at=null where celebrity_id=v_creator and publication_status='published' and archived_at is null;
    update public.celebrities set status='draft',published_at=null where id=v_creator and status<>'draft';
  end if;
end $$;
revoke all on function public.set_kpex_fanpage_public(boolean) from public,anon,authenticated,service_role;

commit;
