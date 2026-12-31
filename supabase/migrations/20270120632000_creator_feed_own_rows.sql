-- The creator feed reads ran the visibility check (fan_web_content_target) on every creator's notices,
-- fan posts and cheers: the planner filtered those tables with it before joining the creator, so a creator
-- with a dozen posts cost the same as the largest one (prod 01/01: about 1.1 s per feed read for any creator).
-- Restrict each table to the creator's rows in the scan itself; the equality is cheaper, so it runs first.
-- Same arguments, rows, order and JSON. Each replace is asserted so a changed definition fails the migration
-- instead of leaving a read unpatched. A definition that already has the change is left as it is, so the file
-- can be run again when the result of a commit was not received. create or replace (via the stored definition) keeps the grants.
-- Rollback: supabase/rollback/20270120632000_creator_feed_own_rows.sql.
begin;
set local lock_timeout='5s';

create or replace function pg_temp.scope_to_creator(p_sig regprocedure, p_aliases text[]) returns void
language plpgsql as $$
declare d text; n text; a text; j text; s text;
begin
  d := pg_catalog.pg_get_functiondef(p_sig);
  n := d;
  foreach a in array p_aliases loop
    j := pg_catalog.format('join creator c on c.id=%s.celebrity_id', a);
    s := j || pg_catalog.format(' and %s.celebrity_id=(select id from creator)', a);
    if pg_catalog.strpos(n, j) = 0 then raise exception 'CREATOR_FEED_PATCH_MISSING % %', p_sig, a; end if;
    -- Strip an earlier application first, so running this file again changes nothing.
    n := pg_catalog.replace(pg_catalog.replace(n, s, j), j, s);
  end loop;
  if n <> d then execute n; end if;
end $$;

-- plain list
select pg_temp.scope_to_creator('public.read_unified_creator_feed(uuid,text,text,text,integer,timestamptz,text,uuid,integer,public.content_locale)', array['n','p','m']);
-- search
select pg_temp.scope_to_creator('public.read_unified_creator_feed(text,uuid,text,text,text,integer,timestamptz,text,uuid,integer,public.content_locale)', array['n','p','m']);
-- media only
select pg_temp.scope_to_creator('public.read_unified_creator_feed(boolean,uuid,text,text,text,integer,timestamptz,text,uuid,integer,public.content_locale)', array['p']);
-- numbered board pages
select pg_temp.scope_to_creator('public.read_creator_feed_position(uuid,text,text,text,text,integer,public.content_locale)', array['n','p','m']);

-- Second cost of the same read: the two post JSON wrappers name their inner call `base` and use it several
-- times. The planner pulls the subquery up and repeats the call at every use (2 x 3 = 6 builds of each post;
-- prod 01/01: about 26 ms per post). `offset 0` keeps the subquery, so each post is built once.
create or replace function pg_temp.build_once(p_sig regprocedure) returns void
language plpgsql as $$
declare d text; n text;
begin
  d := pg_catalog.pg_get_functiondef(p_sig);
  if pg_catalog.strpos(d, ') base offset 0) x') > 0 then return; end if;  -- already applied
  n := pg_catalog.replace(d, ') base) x', ') base offset 0) x');
  if n = d then raise exception 'CREATOR_FEED_PATCH_MISSING %', p_sig; end if;
  execute n;
end $$;

select pg_temp.build_once('public.fan_web_post_json(uuid,uuid,public.content_locale)');
select pg_temp.build_once('public.fan_web_post_json_before_views(uuid,uuid,public.content_locale)');

notify pgrst, 'reload schema';
commit;
