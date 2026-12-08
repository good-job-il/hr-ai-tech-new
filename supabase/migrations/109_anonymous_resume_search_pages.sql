begin;

create function public.find_public_anonymous_resume_page(
  keyword_groups jsonb, match_mode text, region_code text default null,
  experience_band text default null, skill_code text default null,
  employer_code text default null, education_code text default null, page_number integer default 1
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if $8 is null or $8 < 1 then return '{"rows":[],"has_more":false}'; end if;
  if jsonb_typeof($1) is distinct from 'array' or not coalesce($2 in ('all','any'),false) then return '{"rows":[],"has_more":false}'; end if;
  if jsonb_array_length($1) > 12 or octet_length($1::text) > 40000 then return '{"rows":[],"has_more":false}'; end if;
  if exists (select 1 from jsonb_array_elements($1) g
      where jsonb_typeof(g) <> 'object' or jsonb_typeof(g->'codes') is distinct from 'array'
         or not coalesce(g->>'word' ~ '^[[:alnum:]]{1,120}$', false)) then return '{"rows":[],"has_more":false}'; end if;
  if jsonb_array_length($1) = 0 and coalesce($3,$4,$5,$6,$7) is null then return '{"rows":[],"has_more":false}'; end if;

  with eligible as (
    select p.revision, p.metadata->>'role_code' as role_code, p.metadata->>'region_code' as region_code,
      p.metadata->>'experience_band' as experience_band, p.metadata->'skill_codes' as skill_codes,
      nullif(p.metadata->>'education_code','') as education_code,
      to_jsonb(array['role:' || (p.metadata->>'role_code')] ||
        array(select 'role:' || jsonb_array_elements_text(p.metadata->'previous_role_codes')) ||
        array(select 'skill:' || jsonb_array_elements_text(p.metadata->'skill_codes')) ||
        array['education:' || coalesce(p.metadata->>'education_code','')]) as terms,
      lower(concat_ws(' ', p.document->>'profile', p.document->>'experience',
        p.document->>'education', p.document->>'skills', p.document->>'languages')) as searchable
    from public.anonymous_resume_publications p
    join public.verified_candidate_registrations a on a.id = p.user_id
    where p.status = 'published' and ($3 is null or p.metadata->>'region_code' = $3)
      and ($4 is null or p.metadata->>'experience_band' = $4)
      and ($5 is null or (p.metadata->'skill_codes') ? $5)
      and ($6 is null or (p.metadata->'employer_codes') ? $6)
      and ($7 is null or p.metadata->>'education_code' = $7)
  ), matches as (
    select e.* from eligible e
    cross join lateral (
      select count(*) filter (where
        e.terms ?| array(select jsonb_array_elements_text(g->'codes'))
        or (length(g->>'word') >= 2 and strpos(e.searchable,g->>'word') > 0)
      ) as hit from jsonb_array_elements($1) g
    ) h
    where jsonb_array_length($1) = 0 or ($2 = 'all' and h.hit = jsonb_array_length($1))
      or ($2 = 'any' and h.hit > 0)
  ), public_rows as (
    select m.role_code,m.region_code,m.experience_band,m.skill_codes,m.education_code,m.revision as document_key
      from matches m where $6 is null
    union all
    select m.role_code,m.region_code,m.experience_band,'[]'::jsonb,null::text,null::uuid
      from matches m where $6 is not null
      group by m.role_code,m.region_code,m.experience_band having count(*) >= 3
  ), page_rows as (
    select p.* from public_rows p
    order by p.role_code,p.region_code,p.experience_band,p.document_key
    limit 21 offset (($8::bigint - 1) * 20)
  )
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(to_jsonb(r) order by r.role_code,r.region_code,r.experience_band,r.document_key)
      from (select p.* from page_rows p order by p.role_code,p.region_code,p.experience_band,p.document_key limit 20) r), '[]'::jsonb),
    'has_more', (select count(*) > 20 from page_rows)
  ) into result;
  return result;
end;
$$;

revoke all on function public.find_public_anonymous_resume_page(jsonb,text,text,text,text,text,text,integer)
  from public, anon, authenticated;
grant execute on function public.find_public_anonymous_resume_page(jsonb,text,text,text,text,text,text,integer)
  to anon, authenticated;

create or replace function public.find_public_anonymous_resumes(
  keyword_groups jsonb, match_mode text, region_code text default null,
  experience_band text default null, skill_code text default null,
  employer_code text default null, education_code text default null
)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_path_query_array(
    public.find_public_anonymous_resume_page($1,$2,$3,$4,$5,$6,$7,1)->'rows', '$[0 to 11]'
  );
$$;

commit;
