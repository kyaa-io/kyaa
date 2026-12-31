-- Removes the scan restriction and the build-once subqueries added by 20270120635000_creator_feed_own_rows.sql (reads return the same rows, slower).
begin;
set local lock_timeout='5s';

create or replace function pg_temp.unscope(p_sig regprocedure) returns void
language plpgsql as $$
declare d text; a text;
begin
  d := pg_catalog.pg_get_functiondef(p_sig);
  foreach a in array array['n','p','m'] loop
    d := pg_catalog.replace(d, pg_catalog.format(' and %s.celebrity_id=(select id from creator)', a), '');
  end loop;
  execute d;
end $$;

select pg_temp.unscope('public.read_unified_creator_feed(uuid,text,text,text,integer,timestamptz,text,uuid,integer,public.content_locale)');
select pg_temp.unscope('public.read_unified_creator_feed(text,uuid,text,text,text,integer,timestamptz,text,uuid,integer,public.content_locale)');
select pg_temp.unscope('public.read_unified_creator_feed(boolean,uuid,text,text,text,integer,timestamptz,text,uuid,integer,public.content_locale)');
select pg_temp.unscope('public.read_creator_feed_position(uuid,text,text,text,text,integer,public.content_locale)');

create or replace function pg_temp.build_repeated(p_sig regprocedure) returns void
language plpgsql as $$
begin
  execute pg_catalog.replace(pg_catalog.pg_get_functiondef(p_sig), ') base offset 0) x', ') base) x');
end $$;

select pg_temp.build_repeated('public.fan_web_post_json(uuid,uuid,public.content_locale)');
select pg_temp.build_repeated('public.fan_web_post_json_before_views(uuid,uuid,public.content_locale)');

notify pgrst, 'reload schema';
commit;
