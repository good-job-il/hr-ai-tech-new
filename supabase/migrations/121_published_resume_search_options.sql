begin;

create function public.search_published_resume_results(
  clauses jsonb, region_code text, experience_band text, skill_code text,
  employer_code text, education_code text, page_number integer, page_size integer,
  sort_mode text, period_days integer, from_date date, through_date date
)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if page_number is null or page_number < 1
    or page_size is null or page_size not in (20,50,70,100)
    or sort_mode is null or sort_mode not in ('relevance','latest')
    or (period_days is not null and period_days not in (1,3,7,30,365))
    or (from_date is not null and through_date is not null and from_date > through_date)
    or jsonb_typeof(clauses) is distinct from 'array' then
    raise exception 'INVALID_RESUME_SEARCH' using errcode='22023';
  end if;
  if jsonb_array_length(clauses)>2 or octet_length(clauses::text)>80000 then
    raise exception 'INVALID_RESUME_SEARCH' using errcode='22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(clauses) c
    where not coalesce(c->>'scope' in ('resume','experience','roles','skills','education'),false)
      or not coalesce(c->>'mode' in ('all','any','phrase'),false)
      or jsonb_typeof(c->'groups') is distinct from 'array'
      or (c->>'mode'='phrase' and not coalesce(c->>'phrase' ~ '^[[:alnum:]]+( [[:alnum:]]+)*$'
        and length(c->>'phrase')<=240,false))
  ) then
    raise exception 'INVALID_RESUME_SEARCH' using errcode='22023';
  end if;
  if exists (select 1 from jsonb_array_elements(clauses) c where jsonb_array_length(c->'groups') not between 1 and 12)
    or exists (
      select 1 from jsonb_array_elements(clauses) c
      cross join lateral jsonb_array_elements(c->'groups') g
      where jsonb_typeof(g->'codes') is distinct from 'array'
        or not coalesce(g->>'word' ~ '^[[:alnum:]]{1,120}$',false)
    ) then
    raise exception 'INVALID_RESUME_SEARCH' using errcode='22023';
  end if;
  if jsonb_array_length(clauses)=0 and coalesce($2,$3,$4,$5,$6) is null
    and $10 is null and $11 is null and $12 is null then
    return '{"rows":[],"total":0}';
  end if;

  with eligible as (
    select p.revision, p.metadata->>'role_code' as role_code, p.metadata->>'region_code' as region_code,
      p.metadata->>'experience_band' as experience_band, p.metadata->'skill_codes' as skill_codes,
      nullif(p.metadata->>'education_code','') as education_code,
      coalesce(p.reviewed_at,p.submitted_at) as published_at,
      array['role:' || (p.metadata->>'role_code')] ||
        array(select 'role:' || jsonb_array_elements_text(p.metadata->'previous_role_codes')) as role_terms,
      array(select 'skill:' || jsonb_array_elements_text(p.metadata->'skill_codes')) as skill_terms,
      array['education:' || coalesce(p.metadata->>'education_code','')] as education_terms,
      p.document
    from public.anonymous_resume_publications p
    join public.verified_candidate_registrations a on a.id=p.user_id
    where p.status='published'
      and ($2 is null or p.metadata->>'region_code'=$2)
      and ($3 is null or p.metadata->>'experience_band'=$3)
      and ($4 is null or (p.metadata->'skill_codes') ? $4)
      and ($5 is null or (p.metadata->'employer_codes') ? $5)
      and ($6 is null or p.metadata->>'education_code'=$6)
      and ($10 is null or coalesce(p.reviewed_at,p.submitted_at)>=now()-make_interval(days=>$10))
      and ($11 is null or (coalesce(p.reviewed_at,p.submitted_at) at time zone 'Asia/Jerusalem')::date >= $11)
      and ($12 is null or (coalesce(p.reviewed_at,p.submitted_at) at time zone 'Asia/Jerusalem')::date <= $12)
  ), matches as (
    select e.*, evaluation.score
    from eligible e
    cross join lateral (
      select count(*) filter (where
        case c->>'mode'
          when 'phrase' then strpos(' '||scope.content||' ',' '||(c->>'phrase')||' ')>0
          when 'all' then checks.hits=jsonb_array_length(c->'groups')
          else checks.hits>0
        end) as passed,
        coalesce(sum(checks.hits),0) as score
      from jsonb_array_elements(clauses) c
      cross join lateral (
        select trim(regexp_replace(lower(regexp_replace(case c->>'scope'
          when 'experience' then coalesce(e.document->>'experience','')
          when 'roles' then replace(e.role_code,'-',' ')
          when 'skills' then coalesce(e.document->>'skills','')
          when 'education' then coalesce(e.document->>'education','')
          else concat_ws(' ', e.document->>'profile',e.document->>'experience',
            e.document->>'education',e.document->>'skills',e.document->>'languages')
          end,U&'[\0591-\05C7]','','g')), '[^[:alnum:]]+', ' ', 'g')) as content,
          case c->>'scope'
            when 'experience' then '{}'::text[]
            when 'roles' then e.role_terms
            when 'skills' then e.skill_terms
            when 'education' then e.education_terms
            else e.role_terms || e.skill_terms || e.education_terms
          end as codes
      ) scope
      cross join lateral (
        select count(*) filter (where scope.codes && array(select jsonb_array_elements_text(g->'codes'))
          or (length(g->>'word')>=2 and strpos(scope.content,g->>'word')>0)) as hits
        from jsonb_array_elements(c->'groups') g
      ) checks
    ) evaluation
    where evaluation.passed=jsonb_array_length(clauses)
  ), public_rows as (
    select m.role_code,m.region_code,m.experience_band,m.skill_codes,m.education_code,
      m.revision as document_key,m.published_at,m.score
    from matches m where $5 is null
    union all
    select m.role_code,m.region_code,m.experience_band,'[]'::jsonb,null::text,null::uuid,
      null::timestamptz,0::numeric
    from matches m where $5 is not null
    group by m.role_code,m.region_code,m.experience_band having count(*)>=3
  ), numbered as (
    select p.*,row_number() over (order by
      case when $9='latest' then p.published_at end desc nulls last,
      case when $9='relevance' then p.score end desc,
      p.role_code,p.region_code,p.experience_band,p.document_key) as position
    from public_rows p
  )
  select jsonb_build_object(
    'total',(select count(*) from public_rows),
    'rows',coalesce((select jsonb_agg(to_jsonb(n)-'published_at'-'score'-'position' order by position)
      from numbered n
      where n.position>($7::bigint-1)*$8 and n.position<=$7::bigint*$8),'[]'::jsonb)
  ) into result;
  return result;
end;
$$;

revoke all on function public.search_published_resume_results(jsonb,text,text,text,text,text,integer,integer,text,integer,date,date) from public,anon,authenticated;
grant execute on function public.search_published_resume_results(jsonb,text,text,text,text,text,integer,integer,text,integer,date,date) to anon,authenticated;

commit;
