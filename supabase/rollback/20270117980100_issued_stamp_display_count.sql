-- Undo 20270117980100: the screens count every unrevoked stamp again, social stamps included.
begin;
set local lock_timeout = '5s';

create or replace function public.group_fan_sort_stats(p_user uuid,p_creator uuid,p_joined timestamptz)
returns table(hearts bigint,stamps bigint,first_jjinfan_at timestamptz,last_active_at timestamptz)
language sql stable set search_path='' as $$
 select coalesce(h.hearts,0),s.n,
  public.jjinfan_since(p_user,p_creator),
  greatest(p_joined,h.achieved_at,s.last_at,
   (select max(a.occurred_at) from public.fan_activities a where a.app_user_id=p_user and a.celebrity_id=p_creator))
 from (select count(*) n,max(issued_at) last_at from public.community_stamps where app_user_id=p_user and celebrity_id=p_creator and revoked_at is null)s
 left join public.heart_totals()h on h.app_user_id=p_user and h.celebrity_id=p_creator
$$;

do $undo$
declare p record; d text;
begin
  for p in select * from (values
    ('public.read_social_profile_card(uuid,uuid,uuid,public.content_locale)',
     $o$ and public.community_stamp_counts_for_tier(s.kind,s.source_key))::integer$o$, $n$)::integer$n$),
    ('public.social_profile_public_card(uuid,public.content_locale)',
     $o$ and public.community_stamp_counts_for_tier(s.kind,s.source_key))::integer$o$, $n$)::integer$n$),
    ('public.read_group_people(uuid,uuid,text,text,uuid,integer,public.content_locale)',
     $o$ and public.community_stamp_counts_for_tier(s.kind,s.source_key))::integer$o$, $n$)::integer$n$),
    ('public.read_shared_passport_activity(text)',
     $o$ and public.community_stamp_counts_for_tier(cs.kind,cs.source_key)$o$, $n$$n$),
    ('public.read_creator_rank_stats(text[])',
     $o$ and public.community_stamp_counts_for_tier(x.kind, x.source_key)$o$, $n$$n$)
  ) v(fn, old_text, new_text) loop
    d := pg_catalog.pg_get_functiondef(p.fn::regprocedure);
    if (length(d) - length(replace(d, p.old_text, ''))) / length(p.old_text) <> 1 then
      raise exception 'ISSUED_STAMP_DISPLAY_ROLLBACK_ANCHOR: % does not hold "%" exactly once', p.fn, p.old_text;
    end if;
    execute replace(d, p.old_text, p.new_text);
  end loop;

  d := pg_catalog.pg_get_functiondef('public.group_public_directory_owner_functions()'::regprocedure);
  execute replace(d, '''public.community_stamp_counts_for_tier(public.community_stamp_kind,text)'',', '');
end
$undo$;

notify pgrst, 'reload schema';
commit;
