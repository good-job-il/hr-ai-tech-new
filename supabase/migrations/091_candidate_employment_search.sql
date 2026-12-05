begin;

alter table public.candidates add column previous_roles text not null default ''
  check (length(previous_roles) <= 4000);

create or replace function public.save_candidate_professional(candidate uuid, details jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform public.save_candidate_professional_before_cv(candidate,details);
  if details?'experience' or details?'previous_roles' then
    update public.candidates
    set experience=case when details?'experience' then coalesce(details->>'experience','') else experience end,
        previous_roles=case when details?'previous_roles' then coalesce(details->>'previous_roles','') else previous_roles end
    where id=candidate;
  end if;
end;
$$;

-- Both entry points keep their original organization and consent predicates.
do $$
declare
  search_function regprocedure;
  definition text;
  anchor text := $anchor$and (coalesce($2->>'skill','')='' or c.skills ilike '%%'||($2->>'skill')||'%%')$anchor$;
begin
  foreach search_function in array array[
    'public.search_candidate_pool(uuid,jsonb,integer)'::regprocedure,
    'public.search_good_job_workspace_pool(uuid,jsonb,integer)'::regprocedure
  ] loop
    definition := pg_get_functiondef(search_function);
    if length(definition)-length(replace(definition,anchor,''))<>length(anchor) then
      raise exception 'Unexpected candidate search definition for %',search_function;
    end if;
    execute replace(definition,anchor,anchor || $filters$
      and (coalesce(trim($2->>'experience_query'),'')='' or strpos(lower(c.experience),lower(trim($2->>'experience_query')))>0)
      and (coalesce(trim($2->>'previous_role'),'')='' or strpos(lower(c.previous_roles),lower(trim($2->>'previous_role')))>0)$filters$);
  end loop;
end;
$$;

commit;
