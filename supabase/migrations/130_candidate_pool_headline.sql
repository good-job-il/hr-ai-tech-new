begin;

-- Both pool searches use the candidate headline before pagination.
do $$
declare
  target regprocedure;
  definition text;
  anchor text;
  sort_anchor constant text := $sort$when 'updated_at' then 'updated_at'$sort$;
  filter_anchor constant text := $filter$and (coalesce($2->>'status','')=''$filter$;
begin
  foreach target in array array[
    'public.search_candidate_pool(uuid,jsonb,integer)'::regprocedure,
    'public.search_good_job_workspace_pool(uuid,jsonb,integer)'::regprocedure
  ] loop
    definition := pg_get_functiondef(target);
    foreach anchor in array array[sort_anchor,filter_anchor] loop
      if length(definition)-length(replace(definition,anchor,''))<>length(anchor) then
        raise exception 'Unexpected pool search definition: %, %',target,anchor;
      end if;
    end loop;
    definition := replace(definition,sort_anchor,
      $sort$when 'updated_at' then 'updated_at'
        when 'headline' then $headline$nullif(lower(btrim(c.headline)), '')$headline$ $sort$);
    definition := replace(definition,filter_anchor,
      $filter$and (nullif(btrim($2->>'headline_exact'),'') is null
        or lower(btrim(c.headline))=lower(btrim($2->>'headline_exact')))
      and (coalesce($2->>'status','')=''$filter$);
    execute definition;
  end loop;
end
$$;

commit;
