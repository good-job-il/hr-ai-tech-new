begin;

create table public.candidate_work_history (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references public.candidates(id) on delete cascade,
  company text not null check (length(btrim(company)) between 1 and 160),
  industry text not null default '' check (length(industry) <= 120),
  job_title text not null check (length(btrim(job_title)) between 1 and 160),
  started_on date not null,
  ended_on date check (ended_on is null or ended_on >= started_on),
  duties text not null default '' check (length(duties) <= 4000)
);
create index candidate_work_history_candidate on public.candidate_work_history(candidate_id, started_on desc);
alter table public.candidate_work_history enable row level security;
revoke all on public.candidate_work_history from public, anon, authenticated;
grant select, insert on public.candidate_work_history to authenticated;
grant update (company,industry,job_title,started_on,ended_on,duties) on public.candidate_work_history to authenticated;

create policy work_history_read on public.candidate_work_history for select to authenticated
using (public.can_read_candidate(candidate_id));
create policy work_history_write on public.candidate_work_history for all to authenticated
using (public.can_read_candidate(candidate_id) and exists (
  select from public.candidates c where c.id=candidate_id and public.org_capability(c.organization_id,'candidates.write')
))
with check (public.can_read_candidate(candidate_id) and exists (
  select from public.candidates c where c.id=candidate_id and public.org_capability(c.organization_id,'candidates.write')
));

create function public.match_candidate_work(candidate uuid, filters jsonb) returns jsonb
language sql stable security invoker set search_path='' as $$
  select to_jsonb(w)
  from public.candidate_work_history w
  where w.candidate_id=candidate
    and (nullif(btrim(filters->>'work_company'),'') is null or exists(
      select from regexp_split_to_table(filters->>'work_company', ';') term
      where btrim(term)<>'' and strpos(lower(w.company),lower(btrim(term)))>0
    ))
    and (nullif(btrim(filters->>'work_industry'),'') is null or strpos(lower(w.industry),lower(btrim(filters->>'work_industry')))>0)
    and (nullif(btrim(filters->>'work_title'),'') is null or strpos(lower(w.job_title),lower(btrim(filters->>'work_title')))>0)
    and (nullif(btrim(filters->>'work_duties'),'') is null or strpos(lower(w.duties),lower(btrim(filters->>'work_duties')))>0)
    and (nullif(filters->>'work_since','') is null or coalesce(w.ended_on,current_date)>=(filters->>'work_since')::date)
    and (nullif(filters->>'work_months','') is null or coalesce(w.ended_on,current_date)>=
      w.started_on+make_interval(months=>greatest(0,least(960,(filters->>'work_months')::numeric))::integer))
  order by w.started_on desc,w.id
  limit 1
$$;
revoke all on function public.match_candidate_work(uuid,jsonb) from public, anon;
grant execute on function public.match_candidate_work(uuid,jsonb) to authenticated;

do $migration$
declare
  definition text := pg_get_functiondef('public.search_candidate_pool(uuid,jsonb,integer)'::regprocedure);
  anchor constant text := 'and (nullif($2->>''experience_max'','''') is null';
  has_work constant text := $sql$nullif(concat_ws('',btrim($2->>'work_company'),btrim($2->>'work_industry'),btrim($2->>'work_title'),btrim($2->>'work_duties'),$2->>'work_since',$2->>'work_months'),'') is not null$sql$;
  text_field constant text := $sql$case $2->>'field_scope' when 'company' then concat_ws(' ',c.current_company,c.previous_companies) when 'skills' then c.skills when 'duties' then c.experience when 'title' then c.headline else concat_ws(' ',c.headline,c.experience,c.skills,c.current_company,c.previous_companies) end$sql$;
  field_match constant text := $sql$and (
    nullif(btrim($2->>'field_terms'),'') is null or
    (select case $2->>'field_logic'
      when 'any' then coalesce(bool_or(matched),true)
      when 'none' then not coalesce(bool_or(matched),false)
      else coalesce(bool_and(matched),true) end
     from (
       select strpos(lower(coalesce(__FIELD__,'')),lower(btrim(term)))>0 as matched
       from regexp_split_to_table($2->>'field_terms',';') term where btrim(term)<>''
     ) terms)
   )
   $sql$;
begin
  if strpos(definition,'public.match_candidate_work(c.id,$2)')>0 then return; end if;
  if strpos(definition,anchor)=0 or strpos(definition,'jsonb_agg(to_jsonb(c) order by')=0 then
    raise exception 'Candidate pool routine has changed; review work history search migration';
  end if;
  definition:=replace(definition,anchor,'and (not ('||has_work||') or public.match_candidate_work(c.id,$2) is not null) '
    ||replace(field_match,'__FIELD__',text_field)||$sql$
    and (nullif(btrim($2->>'availability_text'),'') is null or strpos(lower(coalesce(c.availability,'')),lower(btrim($2->>'availability_text')))>0)
    and (nullif(btrim($2->>'driving_license'),'') is null or strpos(lower(coalesce(c.driving_license,'')),lower(btrim($2->>'driving_license')))>0)
    $sql$||anchor);
  definition:=replace(definition,'jsonb_agg(to_jsonb(c) order by',
    'jsonb_agg(to_jsonb(c) || case when '||has_work||' then jsonb_build_object(''matched_work'',public.match_candidate_work(c.id,$2)) else ''{}''::jsonb end order by');
  execute definition;
end
$migration$;

commit;
