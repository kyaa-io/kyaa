begin;

create table public.chemi_question_context (
  user_id uuid not null references public.chemi_profiles(user_id) on delete cascade,
  topic text not null,
  value text not null,
  consent_at timestamptz not null default now(),
  primary key (user_id, topic),
  check ((topic = 'work' and value in ('employee', 'student', 'job_seeker', 'freelancer'))
    or (topic = 'love' and value in ('single', 'interested', 'partnered')))
);

alter table public.chemi_question_context enable row level security;
revoke all on table public.chemi_question_context from public, anon, authenticated;

create function public.chemi_optional_question_context(
  p_user uuid, p_action text, p_topic text default null, p_value text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.chemi_lock_user(p_user);
  perform public.chemi_assert_unrestricted(p_user);
  case p_action
    when 'save' then
      insert into public.chemi_question_context (user_id, topic, value)
        values (p_user, p_topic, p_value)
        on conflict (user_id, topic) do update set value = excluded.value, consent_at = now();
      return '{}'::jsonb;
    when 'delete' then
      delete from public.chemi_question_context where user_id = p_user;
      return '{}'::jsonb;
    when 'read' then
      return coalesce((select jsonb_object_agg(topic, value)
        from public.chemi_question_context where user_id = p_user and (p_topic is null or topic = p_topic)), '{}'::jsonb);
    else
      raise exception 'CHEMI_INVALID' using errcode = '22023';
  end case;
end $$;

revoke all on function public.chemi_optional_question_context(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.chemi_optional_question_context(uuid, text, text, text) to service_role;
commit;
