-- FB-1201-STAMP-COUNT-ISSUED: every screen that shows a fan's or a creator's 누적 스탬프 counts the stamps the tier counts
-- (20270117980000): issued and not revoked, social stamps left out (community_stamp_counts_for_tier). These are the fan
-- list and its order, the two profile cards, the group member rows, the shared passport and the creator ranking row.
-- The stamp record lists still show every stamp.
-- Rollback: supabase/rollback/20270117980100_issued_stamp_display_count.sql.
begin;
set local lock_timeout = '5s';

-- last_active_at still follows every stamp: a social stamp is activity.
create or replace function public.group_fan_sort_stats(p_user uuid,p_creator uuid,p_joined timestamptz)
returns table(hearts bigint,stamps bigint,first_jjinfan_at timestamptz,last_active_at timestamptz)
language sql stable set search_path='' as $$
 select coalesce(h.hearts,0),s.n,
  public.jjinfan_since(p_user,p_creator),
  greatest(p_joined,h.achieved_at,s.last_at,
   (select max(a.occurred_at) from public.fan_activities a where a.app_user_id=p_user and a.celebrity_id=p_creator))
 from (select count(*) filter (where public.community_stamp_counts_for_tier(kind,source_key)) n,max(issued_at) last_at
   from public.community_stamps where app_user_id=p_user and celebrity_id=p_creator and revoked_at is null)s
 left join public.heart_totals()h on h.app_user_id=p_user and h.celebrity_id=p_creator
$$;

do $patch$
declare p record; d text; anchor text;
begin
  for p in select * from (values
    ('public.read_social_profile_card(uuid,uuid,uuid,public.content_locale)',
     $o$s.app_user_id=p_profile_id and s.celebrity_id=v_scope and s.revoked_at is null)::integer$o$,
     $n$s.app_user_id=p_profile_id and s.celebrity_id=v_scope and s.revoked_at is null and public.community_stamp_counts_for_tier(s.kind,s.source_key))::integer$n$),
    ('public.social_profile_public_card(uuid,public.content_locale)',
     $o$s.app_user_id=p_profile_id and s.celebrity_id=v_scope and s.revoked_at is null)::integer$o$,
     $n$s.app_user_id=p_profile_id and s.celebrity_id=v_scope and s.revoked_at is null and public.community_stamp_counts_for_tier(s.kind,s.source_key))::integer$n$),
    ('public.read_group_people(uuid,uuid,text,text,uuid,integer,public.content_locale)',
     $o$s.app_user_id=shown.app_user_id and s.celebrity_id=g.celebrity_id and s.revoked_at is null)::integer$o$,
     $n$s.app_user_id=shown.app_user_id and s.celebrity_id=g.celebrity_id and s.revoked_at is null and public.community_stamp_counts_for_tier(s.kind,s.source_key))::integer$n$),
    ('public.read_shared_passport_activity(text)',
     $o$cs.app_user_id=p.app_user_id and cs.celebrity_id=p.celebrity_id and cs.revoked_at is null)$o$,
     $n$cs.app_user_id=p.app_user_id and cs.celebrity_id=p.celebrity_id and cs.revoked_at is null and public.community_stamp_counts_for_tier(cs.kind,cs.source_key))$n$),
    ('public.read_creator_rank_stats(text[])',
     $o$where x.revoked_at is null$o$,
     $n$where x.revoked_at is null and public.community_stamp_counts_for_tier(x.kind, x.source_key)$n$)
  ) v(fn, old_text, new_text) loop
    d := pg_catalog.pg_get_functiondef(p.fn::regprocedure);
    if (length(d) - length(replace(d, p.old_text, ''))) / length(p.old_text) <> 1 then
      raise exception 'ISSUED_STAMP_DISPLAY_ANCHOR: % does not hold "%" exactly once', p.fn, p.old_text;
    end if;
    execute replace(d, p.old_text, p.new_text);
    perform public.b3_owner_execute(p.fn, array['public.community_stamp_counts_for_tier(public.community_stamp_kind,text)']);
  end loop;

  -- group_fan_sort_stats runs with the rights of the directory readers: register the rule with their owners.
  d := pg_catalog.pg_get_functiondef('public.group_public_directory_owner_functions()'::regprocedure);
  if position('community_stamp_counts_for_tier' in d) = 0 then
    anchor := 'ARRAY[';
    if position(anchor in d) = 0 then anchor := 'array['; end if;
    if position(anchor in d) = 0 then raise exception 'ISSUED_STAMP_DISPLAY_SHAPE: owner functions'; end if;
    execute replace(d, anchor, anchor || '''public.community_stamp_counts_for_tier(public.community_stamp_kind,text)'',');
  end if;
end
$patch$;

select public.group_public_directory_owner_access();
select public.group_public_directory_owner_check();
notify pgrst, 'reload schema';
commit;
