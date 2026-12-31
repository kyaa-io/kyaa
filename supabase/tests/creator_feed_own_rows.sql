-- Disposable latest-chain database only, as a superuser (track_functions). Fixtures roll back.
-- The creator feed reads must run the visibility check on the asked creator's rows only, and build each post once.
begin;
set local track_functions='all';
do $$
declare
  author uuid := 'fb100000-0000-4000-8000-000000000001';
  asked uuid := 'fb100000-0000-4000-8000-000000000002';
  other uuid := 'fb100000-0000-4000-8000-000000000003';
  target oid := 'public.fan_web_content_target(uuid,text,uuid,public.content_locale)'::regprocedure;
  before_calls bigint;
  calls bigint;
  page jsonb;
  read_name text;
begin
  insert into public.app_users(id,privy_user_id,verified_email) values(author,'did:privy:feed-scope','feed-scope@example.test');
  insert into public.celebrities(id,slug,status,image_url,published_at,roles,primary_role) values
    (asked,'feed-scope-asked','published','/images/creator.webp',now(),'{creator}','creator'),
    (other,'feed-scope-other','published','/images/creator.webp',now(),'{creator}','creator');
  insert into public.celebrity_localizations(celebrity_id,locale,name,summary,image_alt) values
    (asked,'ko','대상','소개','사진'),(other,'ko','다른','소개','사진');
  insert into public.fan_posts(celebrity_id,app_user_id,body,idempotency_key,create_request_hash)
    select case when g<=2 then asked else other end,author,'scope post '||g,extensions.gen_random_uuid(),'scope'
    from generate_series(1,40) g;
  insert into public.fan_lounge_messages(celebrity_id,app_user_id,body,idempotency_key)
    select case when g<=1 then asked else other end,author,'scope cheer '||g,extensions.gen_random_uuid()
    from generate_series(1,20) g;

  foreach read_name in array array['plain','search','media','position'] loop
    before_calls := coalesce(pg_stat_get_xact_function_calls(target),0);
    if read_name='plain' then
      page := public.read_unified_creator_feed(null::uuid,'feed-scope-asked','all',null,null,null,null,null,20,'ko');
      assert jsonb_array_length(page->'entries')=3, 'plain list returns the creator''s three rows';
    elsif read_name='search' then
      page := public.read_unified_creator_feed(p_search=>'scope',p_app_user_id=>null,p_slug=>'feed-scope-asked');
      assert jsonb_array_length(page->'entries')=3, 'search returns the creator''s three rows';
    elsif read_name='media' then
      page := public.read_unified_creator_feed(p_media_only=>true,p_app_user_id=>null,p_slug=>'feed-scope-asked');
      assert jsonb_array_length(page->'entries')=0, 'no media rows';
    else
      page := public.read_creator_feed_position(null,'feed-scope-asked','all',null,'',0,'ko');
      assert (page->>'total')::int=3, 'position counts the creator''s three rows';
    end if;
    calls := coalesce(pg_stat_get_xact_function_calls(target),0)-before_calls;
    -- The check and the post JSON call it a few times per row; 60 rows of the other creator would show at once.
    assert calls between 1 and 15, format('%s read ran the visibility check %s times', read_name, calls);
  end loop;

  -- One post JSON builds the inner post once, not once per use of it.
  target := 'public.fan_web_post_json_before_wave_video(uuid,uuid,public.content_locale)'::regprocedure;
  before_calls := coalesce(pg_stat_get_xact_function_calls(target),0);
  page := public.fan_web_post_json(null,(select id from public.fan_posts where celebrity_id=asked limit 1),'ko');
  assert page->>'celebritySlug'='feed-scope-asked' and page ? 'viewCount' and page ? 'video', 'post JSON keeps its fields';
  calls := coalesce(pg_stat_get_xact_function_calls(target),0)-before_calls;
  assert calls=1, format('one post JSON built the inner post %s times', calls);
end $$;
rollback;
