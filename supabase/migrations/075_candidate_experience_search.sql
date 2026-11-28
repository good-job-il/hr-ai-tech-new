begin;

-- Extend the existing invoker query, keeping its sort, pagination and RLS.
do $migration$
declare
  definition text := pg_get_functiondef('public.search_candidate_pool(uuid,jsonb,integer)'::regprocedure);
  anchor constant text := 'and (nullif($2->>''experience_max'','''') is null';
  predicate constant text := $sql$and (
      nullif(btrim($2->>'experience_text'),'') is null
      or strpos(lower(c.experience),lower(btrim($2->>'experience_text'))) > 0
    )
    $sql$;
begin
  if strpos(definition,predicate) > 0 then return; end if;
  if strpos(definition,anchor) = 0 then
    raise exception 'Candidate pool routine has changed; review the experience filter migration';
  end if;
  execute replace(definition,anchor,predicate||anchor);
end
$migration$;

commit;
