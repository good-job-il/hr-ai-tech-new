begin;

alter table public.applications add column is_test boolean not null default false;

create view public.platform_reported_applications as
select a.id
from public.applications a
left join public.jobs j on j.id=a.job_id
left join public.organizations o on o.id=j.organization_id
where not a.is_test and (a.external_job_id is not null or not coalesce(o.is_test,false));

revoke all on public.platform_reported_applications from public,anon,authenticated;

create or replace function public.platform_overview() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.is_platform_admin() then raise exception 'Not permitted'; end if;
  return jsonb_build_object(
    'organizations',(select count(*) from public.organizations where not is_test),
    'candidates',(select count(*) from public.candidate_profiles),
    'jobs',(select count(*) from public.jobs j join public.organizations o on o.id=j.organization_id where j.status='open' and not o.is_test),
    'imported',(select count(*) from public.public_job_catalog where external),
    'applications',(select count(*) from public.platform_reported_applications),
    'imports',(
      select coalesce(jsonb_agg(x),'[]'::jsonb)
      from (select s.company,count(e.id) jobs,max(e.verified_at) checked_at
        from public.job_sources s left join public.external_jobs e on e.source_id=s.id group by s.company) x
    )
  );
end $$;

create or replace function public.platform_application_details(page_offset integer default 0)
returns table (
  applicant_name text, applicant_hint text, is_guest boolean,
  job_title text, submitted_at timestamptz, application_status text
)
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Not permitted' using errcode='42501';
  end if;

  return query
  select
    case when strpos(identity.display_name,'@')=0 then left(identity.display_name,160) else '' end,
    case when (identity.display_name='' or strpos(identity.display_name,'@')>0)
      and strpos(identity.contact,'@')>1 then
      left(split_part(identity.contact,'@',1),2)||'•••@'||left(split_part(identity.contact,'@',2),2)||'•••'
    else '' end,
    a.candidate_id is null,
    coalesce(j.title,e.title,'')::text,
    a.created_at,
    a.status::text
  from public.platform_reported_applications reported
  join public.applications a on a.id=reported.id
  left join public.jobs j on j.id=a.job_id
  left join public.external_jobs e on e.id=a.external_job_id
  left join public.candidate_profiles p on p.user_id=a.candidate_id
  left join public.account_settings s on s.user_id=a.candidate_id
  left join auth.users u on u.id=a.candidate_id
  cross join lateral (
    select coalesce(nullif(trim(p.full_name),''),nullif(trim(s.full_name),''),nullif(trim(u.raw_user_meta_data->>'full_name'),''),''),
      coalesce(nullif(trim(a.guest_email),''),u.email::text,'')
  ) as identity(display_name,contact)
  order by a.created_at desc nulls last,a.id desc
  limit 51 offset greatest(0,coalesce(page_offset,0));
end $$;

commit;
