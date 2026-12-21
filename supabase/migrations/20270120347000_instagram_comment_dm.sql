-- Comment keyword -> Instagram private reply (button DM). Server only; no browser role may access these objects.
-- One row per connected professional account. Keyword, copy and link are plain columns so an operator can edit them.
create table public.instagram_dm_accounts (
  ig_user_id text primary key check (ig_user_id ~ '^[0-9]{1,30}$'),
  ig_scoped_id text not null unique check (ig_scoped_id ~ '^[0-9]{1,30}$'),
  username text not null check (username ~ '^[a-z0-9._]{1,30}$'),
  token_ciphertext text not null,
  token_issued_at timestamptz not null,
  token_expires_at timestamptz not null check (token_expires_at > token_issued_at),
  authorization_started_at timestamptz not null,
  enabled boolean not null default true,
  keyword text not null default '오늘정보' check (char_length(regexp_replace(keyword, '\s', '', 'g')) between 1 and 40),
  message_text text not null default '댓글 고마워요! 아래 버튼을 누르면 kyaa에서 오늘 정보를 볼 수 있어요.' check (char_length(message_text) between 1 and 640),
  button_label text not null default 'kyaa에서 보기' check (char_length(button_label) between 1 and 20),
  target_url text not null default 'https://kyaa.io/' check (target_url ~ '^https://'),
  utm_campaign text not null default 'ig_comment_dm' check (utm_campaign ~ '^[a-z0-9_-]{1,60}$'),
  created_at timestamptz not null default now()
);

-- Queue and result log. comment_id is the duplicate guard. No comment text or commenter identity is stored.
create table public.instagram_comment_dms (
  comment_id text primary key check (comment_id ~ '^[0-9_]{1,80}$'),
  ig_user_id text not null references public.instagram_dm_accounts(ig_user_id) on delete cascade,
  media_id text check (media_id ~ '^[0-9_]{1,80}$'),
  comment_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending','sending','sent','skipped','failed')),
  reason text check (char_length(reason) <= 80),
  attempts integer not null default 0,
  attempted_at timestamptz,
  next_attempt_at timestamptz not null default now(),
  lease_until timestamptz,
  message_id text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index instagram_comment_dms_open on public.instagram_comment_dms(next_attempt_at) where status in ('pending','sending');
create index instagram_comment_dms_attempted on public.instagram_comment_dms(ig_user_id, attempted_at);

alter table public.instagram_dm_accounts enable row level security;
alter table public.instagram_comment_dms enable row level security;
revoke all on public.instagram_dm_accounts, public.instagram_comment_dms from public, anon, authenticated;
grant all on public.instagram_dm_accounts, public.instagram_comment_dms to service_role;

-- Hands out due rows without exceeding p_hourly_cap attempts per account in any rolling hour.
-- Comments older than 7 days can no longer receive a private reply. Finished rows are kept 30 days.
create function public.instagram_dm_claim(p_limit integer default 20, p_hourly_cap integer default 750)
returns setof public.instagram_comment_dms language plpgsql security invoker set search_path = '' as $$
begin
  -- One claimer at a time, so two requests cannot both spend the same remaining allowance.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('instagram_dm_claim', 21122026));
  delete from public.instagram_comment_dms where finished_at < now() - interval '30 days';
  update public.instagram_comment_dms set status = 'skipped', reason = 'comment_expired', finished_at = now(), lease_until = null
    where comment_at <= now() - interval '7 days'
      and (status = 'pending' or (status = 'sending' and lease_until < now()));
  -- The lease outlasts one claimed batch: 20 sends at the 8 second request timeout.
  return query
  with due as (
    select d.comment_id, d.ig_user_id, d.next_attempt_at,
      row_number() over (partition by d.ig_user_id order by d.next_attempt_at, d.comment_id) as position
    from public.instagram_comment_dms d
    join public.instagram_dm_accounts a on a.ig_user_id = d.ig_user_id and a.enabled
    where (d.status = 'pending' and d.next_attempt_at <= now()) or (d.status = 'sending' and d.lease_until < now())
  ), allowed as (
    select due.comment_id from due
    where due.position <= p_hourly_cap - (select count(*) from public.instagram_comment_dms s
      where s.ig_user_id = due.ig_user_id and s.attempted_at > now() - interval '1 hour')
    order by due.next_attempt_at, due.comment_id
    limit least(greatest(p_limit, 1), 100)
  )
  update public.instagram_comment_dms d set status = 'sending', attempts = d.attempts + 1, attempted_at = now(),
    lease_until = now() + interval '5 minutes'
  from allowed where d.comment_id = allowed.comment_id
  returning d.*;
end;
$$;
revoke all on function public.instagram_dm_claim(integer,integer) from public, anon, authenticated;
grant execute on function public.instagram_dm_claim(integer,integer) to service_role;

-- Meta's signed deauthorize/deletion callbacks must erase a DM account as well as a fan page connection.
-- Body of 20260912145509 with the one instagram_dm_accounts delete added.
create or replace function public.instagram_delete_subject(p_scoped_id text,p_issued_at timestamptz,p_confirmation_hash text)
returns void language plpgsql security invoker set search_path='' as $$
declare slot public.instagram_connections;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_scoped_id,8092026));
 insert into public.instagram_revocations(subject_hash,issued_at) values(encode(extensions.digest(p_scoped_id,'sha256'),'hex'),p_issued_at)
 on conflict(subject_hash) do update set issued_at=greatest(instagram_revocations.issued_at,excluded.issued_at),expires_at=greatest(instagram_revocations.expires_at,excluded.expires_at);
 delete from public.instagram_owner_flows where payload->'identity'->>'id'=p_scoped_id and authorization_started_at<=p_issued_at+interval '1 second';
 for slot in select c.* from public.instagram_connections c where
   (c.ig_scoped_id=p_scoped_id and c.authorization_started_at<=p_issued_at+interval '1 second')
   or exists(select 1 from public.instagram_connection_flows f where f.celebrity_id=c.celebrity_id and f.payload->'identity'->>'id'=p_scoped_id and f.authorization_started_at<=p_issued_at+interval '1 second')
   for update loop perform public.instagram_disconnect(slot.celebrity_id,slot.generation); end loop;
 delete from public.instagram_dm_accounts where ig_scoped_id=p_scoped_id and authorization_started_at<=p_issued_at+interval '1 second';
 insert into public.instagram_deletion_receipts(confirmation_hash) values(p_confirmation_hash) on conflict do nothing;
end; $$;
