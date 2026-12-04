begin;

create table public.test_jobs_for_cleanup (
  job_id uuid primary key references public.jobs(id) on delete cascade
);
alter table public.test_jobs_for_cleanup enable row level security;
revoke all on public.test_jobs_for_cleanup from public, anon, authenticated;

create function public.can_delete_test_job(job uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.test_jobs_for_cleanup allowed
    join public.jobs j on j.id=allowed.job_id
    where j.id=job and j.is_public is false
      and exists (select 1 from public.test_application_cleanup_owner o where o.user_id=auth.uid())
      and public.org_capability(j.organization_id,'jobs.manage')
      and not exists (
        select 1 from public.applications a where a.job_id=j.id and not public.can_delete_test_application(a.id)
      )
      and not exists (select 1 from public.candidate_placements p where p.job_id=j.id)
      and not exists (select 1 from public.saved_jobs s where s.job_id=j.id)
      and not exists (select 1 from public.pilot_source_jobs p where p.job_id=j.id)
      and not exists (select 1 from public.candidate_source_events e where e.job_id=j.id)
  )
$$;

create function public.delete_test_job(job uuid) returns void
language plpgsql security definer set search_path='' as $$
declare
  organization uuid;
  application uuid;
begin
  if not public.can_delete_test_job(job) then
    raise exception 'Not permitted' using errcode='42501';
  end if;
  select j.organization_id into organization from public.jobs j where j.id=job for update;
  perform 1 from public.applications a where a.job_id=job for update;
  if not public.can_delete_test_job(job) then
    raise exception 'Not permitted' using errcode='42501';
  end if;

  for application in select a.id from public.applications a where a.job_id=job loop
    perform public.delete_test_application(application);
  end loop;
  delete from public.jobs where id=job;
  insert into public.management_audit(organization_id,actor_id,entity_type,entity_id,action,details)
  values(organization,auth.uid(),'jobs',job,'test_job_deleted','{}');
end;
$$;

revoke all on function public.can_delete_test_job(uuid), public.delete_test_job(uuid) from public, anon, authenticated;
grant execute on function public.can_delete_test_job(uuid), public.delete_test_job(uuid) to authenticated;
commit;
