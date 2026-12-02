-- FB-1202-YOONMI-LIVE-PROOF: a new fan-proof kind 'live_purchase' (order screen or receipt of something bought during a live
-- shopping broadcast). It follows the slot 09 path of the other purchase kinds: same submit and review RPCs, the 'proof' dukjil action
-- (points come from the active policy, nothing here), the two-per-creator-month limit, publish consent and the proof board.
--
-- 1. Both proof_type check constraints accept 'live_purchase'.
-- 2. submit_certification_proof and save_admin_certification_mission_v3 accept it (bodies patched in place: each needle must occur once;
--    review_certification_proof, list_proof_missions and read_proof_summary read no kind list and need no change).
-- 3. 이윤미 (/leeyoonmi) gets one active live_purchase mission. A creator shows the kind in the proof tab only while such a mission is
--    active in its window, so any other live-commerce creator is switched on the same way from the admin mission screen (no code change).
--    A database without the slug leaves the seed out; running again adds no second mission.
-- Rollback: supabase/rollback/20270119930000_live_purchase_proof.sql (roll the web back with it).

begin;
set local lock_timeout = '5s';

alter table public.certification_missions drop constraint certification_mission_proof_type;
alter table public.certification_missions add constraint certification_mission_proof_type
  check (proof_type is null or proof_type in ('membership','purchase','receipt','ticket','donation','funding','kyaa_payment','sns_post','live_purchase'));
alter table public.certification_submissions drop constraint certification_submission_proof_type;
alter table public.certification_submissions add constraint certification_submission_proof_type
  check (proof_type is null or proof_type in ('membership','purchase','receipt','ticket','donation','funding','kyaa_payment','sns_post','live_purchase'));

do $migration$
declare
  definition text;
  patches constant text[][] := array[
    array['public.submit_certification_proof(uuid,uuid,text,uuid,boolean,boolean,text[],uuid,text,boolean,text)',
          $n$('membership','purchase','receipt','ticket','donation','funding','kyaa_payment','sns_post')$n$,
          $r$('membership','purchase','receipt','ticket','donation','funding','kyaa_payment','sns_post','live_purchase')$r$],
    array['public.save_admin_certification_mission_v3(uuid,uuid,uuid,uuid,uuid,text,bigint,text,text,text,text,text,text,text,timestamptz,timestamptz,smallint,bigint,public.social_platform,text,text)',
          $n$('membership','purchase','receipt','ticket','donation','funding','kyaa_payment','sns_post')$n$,
          $r$('membership','purchase','receipt','ticket','donation','funding','kyaa_payment','sns_post','live_purchase')$r$]
  ];
  i integer;
begin
  for i in 1 .. array_length(patches, 1) loop
    select pg_catalog.pg_get_functiondef(patches[i][1]::regprocedure) into definition;
    if position(patches[i][3] in definition) > 0 then continue; end if;
    if (length(definition) - length(replace(definition, patches[i][2], ''))) / length(patches[i][2]) <> 1 then
      raise exception 'LIVE_PURCHASE_PATCH_CONTRACT_CHANGED % (%)', patches[i][1], i;
    end if;
    execute replace(definition, patches[i][2], patches[i][3]);
  end loop;
end $migration$;

do $seed$
declare v_creator uuid;
begin
  select id into v_creator from public.celebrities where slug = 'leeyoonmi';
  if v_creator is null then
    raise notice 'leeyoonmi not found; live purchase mission skipped';
    return;
  end if;
  if exists (select 1 from public.certification_missions where celebrity_id = v_creator and proof_type = 'live_purchase') then return; end if;
  insert into public.certification_missions(celebrity_id, immutable_key, status, category, title_ko, title_en, description_ko, description_en,
      instructions_ko, instructions_en, opens_at, closes_at, activated_at, proof_type, proof_platform)
    values (v_creator, 'leeyoonmi-live-purchase', 'active', '라이브쇼핑',
      '라이브쇼핑 구매 인증', 'Live shopping purchase proof',
      '라이브 방송에서 산 주문 내역이나 영수증을 캡처해 올립니다.', 'Upload a screenshot of an order or receipt for something you bought during a live shopping broadcast.',
      '주문 내역이나 영수증 화면을 캡처해 올려 주세요. 이름·주소·연락처는 가려 주세요.', 'Upload a screenshot of the order or receipt. Cover your name, address and contact details.',
      now(), timestamptz '2099-12-31 00:00:00+09', now(), 'live_purchase', 'live_shopping');
end $seed$;

notify pgrst, 'reload schema';
commit;
