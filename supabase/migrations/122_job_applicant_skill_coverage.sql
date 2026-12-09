begin;

create function public.job_applicant_skill_coverage(job uuid, application_ids uuid[], placement_ids uuid[])
returns table(record_id uuid, manual boolean, percentage integer, job_skills text[], missing_skills text[], profile_has_skills boolean)
language sql stable security invoker set search_path = '' as $$
  with position as (
    select j.id, j.organization_id, coalesce(nullif(trim(j.requirements), ''), j.description) as content
    from public.jobs j where j.id = job
  ), lexicon as materialized (
    select * from public.job_skill_lexicon()
  ), requirements as (
    select l.* from position j join lexicon l on j.content ~* l.pattern
  ), eligible as (
    select a.id, false as manual, p.skills
    from position j join public.applications a on a.job_id = j.id
    left join public.candidate_profiles p on p.user_id = a.candidate_id
    where a.id = any(application_ids) and public.can_manage_application(a.id)
    union all
    select a.id, true, c.skills
    from position j
    join public.candidate_placements a on a.job_id = j.id and a.organization_id = j.organization_id
    left join public.candidates c on c.id = a.candidate_id and c.organization_id = j.organization_id
    where a.id = any(placement_ids) and public.can_manage_placement(a.id)
  ), coverage as (
    select a.id, a.manual,
      exists(select 1 from lexicon l where a.skills ~* l.pattern) as known,
      count(r.label) as required_count,
      count(r.label) filter (where a.skills ~* r.pattern) as matched_count,
      coalesce(array_agg(r.label order by r.label) filter (where r.label is not null), '{}') as job_skills,
      coalesce(array_agg(r.label order by r.label)
        filter (where r.label is not null and (a.skills ~* r.pattern) is not true), '{}') as missing_skills
    from eligible a left join requirements r on true
    group by a.id, a.manual, a.skills
  )
  select c.id, c.manual,
    case when c.known and c.required_count >= 2
      then round(100.0 * c.matched_count / c.required_count)::integer end,
    c.job_skills, c.missing_skills, c.known
  from coverage c
$$;

revoke all on function public.job_applicant_skill_coverage(uuid, uuid[], uuid[]) from public, anon;
grant execute on function public.job_applicant_skill_coverage(uuid, uuid[], uuid[]) to authenticated;

alter table public.recruitment_team_views add column sort_order text
  check (sort_order in ('match', 'newest', 'oldest'));
grant update (sort_order) on public.recruitment_team_views to authenticated;

commit;
