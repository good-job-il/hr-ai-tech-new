begin;

create function public.search_good_job_anonymous_residence(city text, page_number integer, job_title text)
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
    or length(job_title)>120 or page_number is null or page_number<1 then
    raise exception 'INVALID_RESIDENCE_SEARCH' using errcode='22023';
  end if;

  -- Keep the internal pool's city matching and per-candidate visibility.
  matched := public.search_good_job_workspace_pool(org,
    jsonb_build_object('city',city,'job_title',job_title,'pool','all','sort_by','created_at','page_size','20'),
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

revoke all on function public.search_good_job_anonymous_residence(text,integer,text) from public,anon,authenticated;
grant execute on function public.search_good_job_anonymous_residence(text,integer,text) to authenticated;

-- Keep the previously deployed city-only client working.
create or replace function public.search_good_job_anonymous_residence(city text, page_number integer default 1)
returns jsonb language sql stable security invoker set search_path='' as $body$
  select public.search_good_job_anonymous_residence(city,page_number,null::text);
$body$;

commit;
