-- Local fixture only. Both the wallet postings and the item are rolled back.
do $$ begin if inet_server_addr() is not null and not inet_server_addr() << '127.0.0.0/8'::inet then
  raise exception 'Local database required'; end if; end $$;
begin;
do $$
declare
  actor uuid; item uuid; post uuid; ad uuid; result jsonb; before_balance bigint; click uuid := gen_random_uuid();
begin
  select id into actor from public.app_users u where public.dukjil_b3_payable(u.id)
    and not exists (select 1 from public.dukjil_action_log l where l.app_user_id=u.id and action_key in ('ad_click','ad_video')) limit 1;
  select n.id into post from public.celebrity_notices n join public.celebrities c on c.id=n.celebrity_id
    where n.post_type='artist_post' and n.publication_status='published' and n.archived_at is null
    and c.status='published' and c.archived_at is null and public.creator_listed(c.id)
    and public.fan_web_content_target(null,'notice',n.id,'ko') is not null limit 1;
  if actor is null or post is null then raise exception 'missing test fixtures'; end if;
  insert into public.notice_items(notice_id,category,brand,name,link_url,is_public,creator_confirmed_at)
    values(post,'fashion','Example','Shirt','https://example.com/shop',true,now()) returning id into item;
  before_balance := public.group_wallet_balance(actor,'fan_point');
  perform public.record_daily_buy_click(null,item,click,'ko',true);
  perform public.record_daily_buy_click(null,item,click,'ko',true);
  perform public.record_daily_buy_click(actor,item,gen_random_uuid(),'ko',false);
  if (select count(*) from public.daily_buy_clicks where item_id=item) <> 2
    or not exists(select from public.daily_buy_clicks where item_id=item and notice_id=post and brand='Example' and app_user_id is null)
    or public.group_wallet_balance(actor,'fan_point') <> before_balance then raise exception 'guest / disabled'; end if;
  perform public.record_daily_buy_click(actor,item,gen_random_uuid(),'ko',true);
  result := public.record_daily_buy_click(actor,item,gen_random_uuid(),'ko',true);
  if result->>'replayed' is distinct from 'true' or public.group_wallet_balance(actor,'fan_point') <> before_balance+5
    or (select count(*) from public.daily_buy_clicks where item_id=item) <> 4
    or (select count(*) from public.dukjil_action_log where app_user_id=actor and target_key='item:'||item) <> 1
    or public.read_daily_buy_rewards_today(actor)->'claimed' <> jsonb_build_array(item)
    or public.read_ad_click_rewards_today(actor)->'claimed' <> '[]'::jsonb
    or exists(select from public.ad_reward_click_daily where banner_id=item) then raise exception 'repeated click'; end if;
  for i in 1..10 loop
    insert into public.home_banners(kind,publication_status,placement,category) values('announcement','published','home','ad') returning id into ad;
    result := public.record_ad_click_reward(actor,ad);
  end loop;
  if result->>'reason' is distinct from 'POINT_CAP' or public.group_wallet_balance(actor,'fan_point') <> before_balance+50 then raise exception 'shared cap'; end if;
  update public.notice_items set is_public=false where id=item;
  perform public.record_daily_buy_click(actor,item,gen_random_uuid(),'ko',true);
  if (select count(*) from public.daily_buy_clicks where item_id=item) <> 4 then raise exception 'hidden'; end if;
  if has_function_privilege('anon','public.record_daily_buy_click(uuid,uuid,uuid,public.content_locale,boolean)','execute')
    or has_table_privilege('authenticated','public.daily_buy_clicks','select') then raise exception 'permissions'; end if;
  raise notice 'DAILY_BUY_CLICK_TEST PASS';
end $$;
rollback;
