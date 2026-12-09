begin;

-- The residence facade uses the same filtering and row visibility as the
-- authorized workspace. Extend only the row window supported by that query.
do $migration$
declare
  definition text := pg_get_functiondef('public.search_good_job_workspace_pool(uuid,jsonb,integer)'::regprocedure);
  row_limit text := $anchor$when $2->>'page_size'='50' then 50 else 25 end$anchor$;
  page_offset text := $anchor$when '50' then 50 else 25 end$anchor$;
begin
  if strpos(definition,row_limit)=0 or strpos(definition,page_offset)=0 then
    raise exception 'Unexpected page window in the organization candidate search';
  end if;
  definition:=replace(definition,row_limit,
    $limit$when $2->>'page_size'='50' then 50 when $2->>'page_size'='70' then 70 when $2->>'page_size'='100' then 100 else 25 end$limit$);
  definition:=replace(definition,page_offset,
    $offset$when '50' then 50 when '70' then 70 when '100' then 100 else 25 end$offset$);
  execute definition;
end;
$migration$;

create function public.search_good_job_anonymous_residence_results(city text, page_number integer, job_title text, page_size integer)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare
  org constant uuid := '9ebb58cd-1ebb-41bd-9b6f-07883551cac9';
  matched jsonb;
  cards jsonb;
begin
  if auth.uid() is null or not public.is_member(org)
    or not public.org_capability(org,'candidates.write') then
    raise exception 'CANDIDATE_POOL_ACCESS_REQUIRED' using errcode='42501';
  end if;
  city := btrim(city);
  job_title := nullif(btrim(job_title),'');
  if city is null or length(city) not between 2 and 100
    or strpos(city,'%')>0 or strpos(city,'_')>0 or strpos(city,chr(92))>0
    or length(job_title)>120 or page_number is null or page_number<1
    or page_size is null or page_size not in (20,50,70,100) then
    raise exception 'INVALID_RESIDENCE_SEARCH' using errcode='22023';
  end if;

  matched := public.search_good_job_workspace_pool(org,
    jsonb_build_object('city',city,'job_title',job_title,'pool','all','sort_by','created_at','page_size',page_size::text),
    page_number-1);

  select coalesce(jsonb_agg(jsonb_build_object('experience_band',
    case
      when jsonb_typeof(candidate->'experience_years') is distinct from 'number' then null
      when (candidate->>'experience_years')::numeric < 1 then null
      when (candidate->>'experience_years')::numeric < 4 then 'one-to-three'
      when (candidate->>'experience_years')::numeric < 7 then 'four-to-six'
      else 'seven-plus'
    end) order by ordinality),'[]'::jsonb)
  into cards
  from jsonb_array_elements(matched->'rows') with ordinality as hit(candidate,ordinality);

  return jsonb_build_object('total',matched->'count','rows',cards);
end;
$$;

revoke all on function public.search_good_job_anonymous_residence_results(text,integer,text,integer) from public,anon,authenticated;
grant execute on function public.search_good_job_anonymous_residence_results(text,integer,text,integer) to authenticated;

create or replace function public.search_good_job_anonymous_residence(city text, page_number integer, job_title text)
returns jsonb language sql stable security invoker set search_path='' as $$
  select public.search_good_job_anonymous_residence_results(city,page_number,job_title,20);
$$;

commit;
