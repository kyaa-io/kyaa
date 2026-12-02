-- Use the published favorite already selected by the stamp ranking query.
do $patch$
declare
  definition text := pg_get_functiondef('public.read_home_fan_ranking_stamps(uuid,text,integer)'::regprocedure);
  anchor constant text := $old$'favorite', (select pg_catalog.jsonb_build_object('slug', c.slug,$old$;
begin
  if (length(definition) - length(replace(definition, anchor, ''))) <> length(anchor) then
    raise exception 'Expected a single favorite in the stamp ranking query';
  end if;
  execute replace(definition, anchor, anchor || $new$ 'imageUrl', c.image_url,$new$);
end
$patch$;
