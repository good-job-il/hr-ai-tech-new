begin;

create index client_feedback_presentation_date on public.client_feedback(presentation_id,created_at);

create function public.recruitment_referral_report(org uuid, job uuid default null, branch text default null, intake_source text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not public.org_capability(org,'reports.read') then raise exception 'Not permitted'; end if;
  return (
    with placements as materialized (
      select p.id from public.candidate_placements p
      join public.jobs j on j.id=p.job_id and j.organization_id=p.organization_id
      where p.organization_id=org and public.can_read_candidate(p.candidate_id)
      and (job is null or job=p.job_id) and (branch is null or branch=j.location)
      and (intake_source is null or intake_source=p.source)
    ), referrals as (
      select cp.shared_at,cp.revoked_at,
        (select min(f.created_at) from public.client_feedback f
         where f.presentation_id=cp.id and f.created_at>=cp.shared_at) first_response
      from placements p join public.client_presentations cp on cp.placement_id=p.id
    )
    select jsonb_build_object('referred',count(*),'responded',count(first_response),
      'waiting',count(*) filter(where first_response is null and revoked_at is null),
      'median_response_hours',round((percentile_cont(0.5) within group
        (order by extract(epoch from (first_response-shared_at))/3600))::numeric,1),
      'starts',(select count(*) from placements p join public.placement_employment e on e.placement_id=p.id where e.starts_on<=current_date))
    from referrals
  );
end
$$;
revoke all on function public.recruitment_referral_report(uuid,uuid,text,text) from public,anon;
grant execute on function public.recruitment_referral_report(uuid,uuid,text,text) to authenticated;

commit;
