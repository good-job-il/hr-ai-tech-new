begin;

create function public.recruitment_source_stage_report(org uuid, job uuid default null)
returns table (source_kind text, source_name text, stage text, total bigint)
language plpgsql stable security invoker set search_path='' as $$
begin
  if not public.org_capability(org,'reports.read') then
    raise exception 'NOT_PERMITTED' using errcode='42501';
  end if;

  return query
  with records as (
    select 'website'::text as kind, ''::text as name, a.status
    from public.jobs j join public.applications a on a.job_id=j.id
    where j.organization_id=org and (job is null or j.id=job)
    union all
    select case when btrim(p.source)='manual' then 'pool'
                when nullif(btrim(p.source),'') is null then 'unknown'
                else 'recorded' end,
           case when btrim(p.source)='manual' then '' else coalesce(nullif(btrim(p.source),''),'') end,
           p.status
    from public.candidate_placements p
    join public.jobs j on j.id=p.job_id and j.organization_id=p.organization_id
    where p.organization_id=org and (job is null or j.id=job)
  )
  select r.kind,r.name,r.status,count(*) from records r
  group by r.kind,r.name,r.status
  order by r.kind,r.name,r.status;
end;
$$;

revoke all on function public.recruitment_source_stage_report(uuid,uuid) from public,anon,authenticated;
grant execute on function public.recruitment_source_stage_report(uuid,uuid) to authenticated;

notify pgrst,'reload schema';
commit;
