-- Run from the repository root: the lines are apps/web/server/__fixtures__/source-address-lines.json, the table the web test
-- (apps/web/server/notice/source-cover.test.ts) reads too. Both readers must give the address written beside each line. Nothing is written.
\set ON_ERROR_STOP on
\set lines `cat apps/web/server/__fixtures__/source-address-lines.json`
do $$ begin if inet_server_addr() is not null and not inet_server_addr() << '127.0.0.0/8'::inet then
  raise exception 'Local database required'; end if; end $$;
select set_config('test.lines', :'lines', false) \gset ignored_
do $$
declare wrong text; lines jsonb := current_setting('test.lines')::jsonb;
begin
  if jsonb_array_length(lines) < 80 then raise exception 'lines %', jsonb_array_length(lines); end if;
  select string_agg(format('%s: %L, expected %L', line->>'name', public.source_address_line(line->'node'), line->>'href'), E'\n') into wrong
    from jsonb_array_elements(lines) line where public.source_address_line(line->'node') is distinct from line->>'href';
  if wrong is not null then raise exception E'source_address_line\n%', wrong; end if;
  if has_function_privilege('anon','public.source_address_line(jsonb)','execute') or has_function_privilege('authenticated','public.source_address_line(jsonb)','execute')
    or has_function_privilege('service_role','public.source_address_line(jsonb)','execute') then raise exception 'execute rights'; end if;
end $$;
\t on
\a
select line->>'name', coalesce(public.source_address_line(line->'node'), '-') from jsonb_array_elements(:'lines'::jsonb) line;
