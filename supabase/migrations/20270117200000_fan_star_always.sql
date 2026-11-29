-- STAR-ALWAYS-1129 (user 2026-11-29): a fan always has the star. The creator ranking counts stars (fan_reactions) while other
-- fan counts include passport holders and live reservations, so a fan who never pressed the star made the two disagree.
--
-- 1. Whoever becomes a fan gets the star in the same transaction, through the same react_to_creator the button calls:
--    passport issued, live reservation, fan or brand page joined, favorite named. A star that cannot be made (no wallet,
--    unpublished page, any error) never fails the action that made the person a fan.
--    kyaa-wave-fanpage is left out: there the star is a Wave mission the fan completes themself.
-- 2. Stars for people who were fans before this are made by a separate data step, with fan_reactions.backfilled_at set and
--    completed_at = their first fan action. Such a star pays nothing, raises no operator alert or product event, and does not
--    count as taking part in a like event. It is recorded on chain through the same lane as any other star.
-- This migration creates no star by itself.
-- Rollback: supabase/rollback/20270117200000_fan_star_always.sql
begin;
set local lock_timeout = '5s';

alter table public.fan_reactions add column backfilled_at timestamptz;
comment on column public.fan_reactions.backfilled_at is
  'Set only when the star was filled in later for an existing fan: no reward, alert, product event or like-event entry.';

create or replace function public.reject_reaction_business_mutation()
returns trigger language plpgsql set search_path='' as $$
begin
  if tg_op='DELETE' or new.id<>old.id or new.app_user_id<>old.app_user_id
    or new.celebrity_id<>old.celebrity_id or new.business_status<>old.business_status
    or new.blockchain_job_id<>old.blockchain_job_id or new.completed_at<>old.completed_at
    or new.backfilled_at is distinct from old.backfilled_at
  then raise exception 'fan reaction is append-only'; end if;
  if old.mint_status='minted' and new is distinct from old then raise exception 'minted reaction is immutable'; end if;
  return new;
end $$;

-- The body of the star function moves here unchanged, except that the completion time and the backfill mark are arguments.
create function public.fan_star_create(
  p_app_user_id uuid,p_celebrity_id uuid,p_reaction_id uuid,p_job_id uuid,p_issuance_id text,
  p_occurred_at timestamptz,p_backfilled_at timestamptz
) returns jsonb language plpgsql security definer set search_path='' as $$
declare existing public.fan_reactions%rowtype;slug text;recipient text;payload jsonb;
  v_outbox_id uuid;v_operation_key text;v_occurred_at timestamptz:=coalesce(p_occurred_at,clock_timestamp());
begin
  if p_reaction_id is null or p_job_id is null or coalesce(p_issuance_id,'') !~ '^0x[0-9a-f]{64}$'
  then raise exception 'P2_REACTION_INPUT_INVALID' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('reaction:'||p_app_user_id::text||':'||p_celebrity_id::text,0));
  perform 1 from public.app_users u where u.id=p_app_user_id and u.status='active' for update;
  if not found then raise exception 'P2_USER_UNAVAILABLE' using errcode='42501'; end if;
  select * into existing from public.fan_reactions r where r.app_user_id=p_app_user_id and r.celebrity_id=p_celebrity_id;
  if found then return jsonb_build_object('reactionId',existing.id,'status',existing.business_status,
    'mintStatus',existing.mint_status,'blockchainJobId',existing.blockchain_job_id,'fanActionOutboxId',existing.fan_action_outbox_id,'created',false,
    'passportExists',exists(select 1 from public.fan_passports p where p.app_user_id=p_app_user_id and p.celebrity_id=p_celebrity_id)); end if;
  select c.slug into slug from public.celebrities c where c.id=p_celebrity_id and c.status='published' and c.archived_at is null for key share;
  if not found then raise exception 'P2_CREATOR_NOT_FOUND' using errcode='P0002'; end if;
  select w.address into recipient from public.user_wallets w where w.app_user_id=p_app_user_id and w.chain_id=91342
    and w.provider='privy' and w.wallet_type='embedded' for key share;
  if not found then raise exception 'P2_WALLET_NOT_READY' using errcode='55000'; end if;
  payload:=jsonb_build_object('recipient',recipient,'celebritySlug',slug,'issuanceId',p_issuance_id,'reactionType','FirstReaction');
  v_operation_key:='byus:reaction:v1:'||p_reaction_id::text;
  if public.fan_action_native_enabled(6,p_app_user_id,p_celebrity_id) then
    v_outbox_id:=public.enqueue_fan_action_source('fan_reactions',p_reaction_id::text,p_app_user_id,p_celebrity_id,null,
      v_occurred_at,6,jsonb_build_array(jsonb_build_object('entityType','reaction','entityId',p_reaction_id,'kind',1,
        'issuanceKey',p_issuance_id,'operationKey',v_operation_key,'legacyPayload',payload)));
    insert into public.fan_reactions(id,app_user_id,celebrity_id,blockchain_job_id,fan_action_outbox_id,completed_at,backfilled_at)
      values(p_reaction_id,p_app_user_id,p_celebrity_id,null,v_outbox_id,v_occurred_at,p_backfilled_at) returning * into existing;
  else
    insert into public.blockchain_jobs(id,entity_type,entity_id,operation_key,payload_version,payload)
      values(p_job_id,'reaction',p_reaction_id,v_operation_key,1,payload);
    insert into public.fan_reactions(id,app_user_id,celebrity_id,blockchain_job_id,completed_at,backfilled_at)
      values(p_reaction_id,p_app_user_id,p_celebrity_id,p_job_id,v_occurred_at,p_backfilled_at) returning * into existing;
  end if;
  return jsonb_build_object('reactionId',existing.id,'status',existing.business_status,
    'mintStatus',existing.mint_status,'blockchainJobId',existing.blockchain_job_id,'fanActionOutboxId',existing.fan_action_outbox_id,'created',true,
    'passportExists',exists(select 1 from public.fan_passports p where p.app_user_id=p_app_user_id and p.celebrity_id=p_celebrity_id));
end $$;

-- The old body sits in a delegate whose name ends in a per-database hash, behind the react_to_creator wrapper. Point that
-- delegate at fan_star_create. Stop if its body is not the one moved above.
do $delegate$
declare name text; target pg_catalog.pg_proc;
begin
  name:=substring((select prosrc from pg_catalog.pg_proc where oid='public.react_to_creator(uuid,uuid,uuid,uuid,text)'::regprocedure)
    from 'public[.](react_to_creator_fw_[0-9a-f]{8})[(]');
  if name is null then raise exception 'FAN_STAR_REACTION_DELEGATE_MISSING'; end if;
  select * into strict target from pg_catalog.pg_proc where pronamespace='public'::regnamespace and proname=name;
  if pg_catalog.md5(target.prosrc)<>'a2c6a22231544d40b934bda12c8328f0' then raise exception 'FAN_STAR_REACTION_BODY_CHANGED'; end if;
  execute format($f$create or replace function public.%I(
    p_app_user_id uuid,p_celebrity_id uuid,p_reaction_id uuid,p_job_id uuid,p_issuance_id text
  ) returns jsonb language plpgsql security definer set search_path='' as $body$
  begin
    return public.fan_star_create(p_app_user_id,p_celebrity_id,p_reaction_id,p_job_id,p_issuance_id,null,null);
  end $body$$f$,name);
end $delegate$;

-- Who can get a star at all. The data step uses the same rule, so it fills exactly what the triggers would have made.
create function public.fan_star_eligible(p_app_user_id uuid,p_celebrity_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.app_users u where u.id=p_app_user_id and u.status='active')
    and exists(select 1 from public.celebrities c where c.id=p_celebrity_id and c.status='published' and c.archived_at is null
      and c.slug<>'kyaa-wave-fanpage')
    and exists(select 1 from public.user_wallets w where w.app_user_id=p_app_user_id and w.chain_id=91342
      and w.provider='privy' and w.wallet_type='embedded')
$$;

create function public.ensure_fan_star(p_app_user_id uuid,p_celebrity_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare v_reaction uuid:=extensions.gen_random_uuid();
begin
  if exists(select 1 from public.fan_reactions r where r.app_user_id=p_app_user_id and r.celebrity_id=p_celebrity_id)
     or not public.fan_star_eligible(p_app_user_id,p_celebrity_id) then return; end if;
  -- The database cannot compute the app's keccak id, so it derives one the way it already does for stamps it issues.
  perform public.react_to_creator(p_app_user_id,p_celebrity_id,v_reaction,extensions.gen_random_uuid(),
    '0x'||encode(extensions.digest('byus:reaction:v1:'||v_reaction::text,'sha256'),'hex'));
exception when others then
  raise warning 'FAN_STAR_SKIPPED sqlstate=% %',sqlstate,sqlerrm;
end $$;

-- One trigger function for the four ways in. Trigger names start with zzzz_ so that every other effect of the same
-- insert (page join, stamp attachment, rewards) has run before the star is made.
create function public.fan_star_on_fan_entry()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_celebrity uuid;
begin
  if tg_table_name in ('fan_passports','live_reservations') then
    v_celebrity:=new.celebrity_id;
  elsif tg_table_name='fan_profile_public_fields' then
    v_celebrity:=new.favorite_celebrity_id;
  elsif tg_table_name='group_memberships' then
    if new.role<>'member' then return null; end if;
    select g.celebrity_id into v_celebrity from public.group_pages g where g.id=new.page_id and g.kind in ('fan','brand');
    -- An artist's own account is not a fan of the page. A passport holder is handled by the passport trigger, and the page
    -- join written during passport issuance must not make the star before the passport's own triggers have run.
    if exists(select 1 from public.group_artist_bindings b where b.page_id=new.page_id and b.app_user_id=new.app_user_id)
       or exists(select 1 from public.fan_passports p where p.app_user_id=new.app_user_id and p.celebrity_id=v_celebrity) then
      return null;
    end if;
  end if;
  if v_celebrity is not null then perform public.ensure_fan_star(new.app_user_id,v_celebrity); end if;
  return null;
end $$;

create trigger zzzz_fan_star after insert on public.fan_passports
  for each row execute function public.fan_star_on_fan_entry();
create trigger zzzz_fan_star after insert on public.live_reservations
  for each row execute function public.fan_star_on_fan_entry();
create trigger zzzz_fan_star after insert on public.group_memberships
  for each row execute function public.fan_star_on_fan_entry();
create trigger zzzz_fan_star after insert or update of favorite_celebrity_id on public.fan_profile_public_fields
  for each row execute function public.fan_star_on_fan_entry();

revoke all on function public.fan_star_create(uuid,uuid,uuid,uuid,text,timestamptz,timestamptz),
  public.fan_star_eligible(uuid,uuid),public.ensure_fan_star(uuid,uuid),public.fan_star_on_fan_entry()
  from public,anon,authenticated,service_role;

-- A backfilled star is invisible to rewards, the operator's chat alerts, product events and like-event participant lists.
-- Ranking and fan counts keep reading every star.
do $$
declare patch record; def text;
begin
  for patch in select * from (values
    ('public.reward_fan_ticket_activity_event()',
      $a$when 'fan_reactions' then action:='reaction';$a$,
      $b$when 'fan_reactions' then if to_jsonb(new)->>'backfilled_at' is not null then return new; end if; action:='reaction';$b$),
    -- The same list also feeds the administrator's later ticket backfill, so it must not hold these stars either.
    ('public.fan_ticket_activity_sources_v1(uuid,uuid)',
      $a$r.id,r.completed_at from public.fan_reactions r$a$,
      $b$r.id,r.completed_at from public.fan_reactions r where r.backfilled_at is null$b$),
    ('public.capture_telegram_activity()',
      $a$k:='reaction_completed'; happened:=new.completed_at;$a$,
      $b$if to_jsonb(new)->>'backfilled_at' is not null then return new; end if; k:='reaction_completed'; happened:=new.completed_at;$b$),
    ('public.project_committed_product_event_v1()',
      $a$elsif tg_table_name='fan_reactions' then$a$,
      $b$elsif tg_table_name='fan_reactions' then if to_jsonb(new)->>'backfilled_at' is not null then return new; end if;$b$),
    ('public.list_admin_event_participants(uuid,uuid,text,timestamptz,timestamptz,uuid,integer,text,timestamptz,timestamptz,text)',
      $a$where p_event in ('x-mission','page-like') and r.business_status='completed'$a$,
      $b$where p_event in ('x-mission','page-like') and r.business_status='completed' and r.backfilled_at is null$b$),
    ('public.read_public_past_event_stats()',
      $a$where c.slug='x-opening-1116'),$a$,
      $b$where c.slug='x-opening-1116' and r.backfilled_at is null),$b$),
    ('public.read_public_past_event_stats()',
      $a$where r.completed_at>=w.starts_at and $a$,
      $b$where r.backfilled_at is null and r.completed_at>=w.starts_at and $b$)
  ) as p(target,anchor,replacement) loop
    def:=pg_catalog.pg_get_functiondef(patch.target::regprocedure);
    if position(patch.anchor in def)=0 then raise exception 'FAN_STAR_PATCH_ANCHOR_MISSING: %',patch.target; end if;
    execute replace(def,patch.anchor,patch.replacement);
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
