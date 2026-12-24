-- The admin proof queue also says which language the applicant uses, so a reviewer's reason reaches the member in that language
-- (12/24: every reason on file was Korean, also for members who use the app in English). Same function, one added key.
create or replace function public.get_admin_proof_queue(p_actor uuid, p_status text default 'pending')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_allow uuid;
begin
  if p_actor is null then raise exception 'ADMIN_REQUIRED' using errcode = 'P0001'; end if;
  select a.id into v_allow from public.admin_allowlist a
    join public.app_users u on u.id = p_actor and u.status = 'active' and u.verified_email = a.email
    where a.active limit 1;
  if v_allow is null then raise exception 'ADMIN_REQUIRED' using errcode = 'P0001'; end if;
  if p_status is null or p_status not in ('pending','in_review','approved','rejected','changes_requested') then
    raise exception 'PROOF_INVALID' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', s.id, 'status', s.status, 'revision', s.review_revision, 'createdAt', s.submitted_at,
      'proofType', s.proof_type, 'publishConsent', s.publish_consent, 'amountVisible', coalesce(s.amount_visible, false),
      'applicantName', coalesce(nullif(btrim(pr.nickname), ''), 'Fan'),
      'applicantLocale', coalesce(au.preferred_locale, 'ko'),
      'creatorName', (select l.name from public.celebrity_localizations l where l.celebrity_id = s.celebrity_id order by (l.locale = 'ko') desc, l.locale limit 1),
      'duplicateOf', coalesce((select jsonb_agg(d.id order by d.submitted_at, d.id) from public.certification_submissions d
         where d.id <> s.id and d.proof_type is not null and d.image_phash && s.image_phash), '[]'::jsonb),
      'rejectionReason', s.rejection_reason,
      'uploadIds', coalesce((select jsonb_agg(u.id order by u.created_at, u.id) from public.certification_uploads u
         where u.consumed_submission_id = s.id and u.purged_at is null), '[]'::jsonb),
      'postBody', s.post_body) order by s.submitted_at desc, s.id desc)
    from public.certification_submissions s
    left join public.user_profiles pr on pr.app_user_id = s.app_user_id
    left join public.app_users au on au.id = s.app_user_id
    where s.proof_type is not null and s.status::text = p_status), '[]'::jsonb);
end $$;
