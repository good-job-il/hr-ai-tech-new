begin;

alter table public.good_job_intake_config
  add column organization_id uuid references public.organizations(id) on delete cascade;
update public.good_job_intake_config set organization_id='9ebb58cd-1ebb-41bd-9b6f-07883551cac9';
alter table public.good_job_intake_config
  alter column organization_id set not null,
  drop constraint good_job_intake_config_pkey,
  drop constraint good_job_intake_config_integration_check,
  add primary key (organization_id),
  add unique (token_digest),
  add check (length(integration) between 4 and 253);

create function public.resolve_website_intake(digest text)
returns uuid language sql stable security definer set search_path='' as $$
  select c.organization_id from public.good_job_intake_config c
  join public.memberships m using(organization_id)
  join public.organizations o on o.id=c.organization_id
  where c.token_digest=digest and m.user_id=c.intake_actor
    and m.status='active' and m.role='org_admin' and o.kind in ('agency','employer')
$$;

create or replace function public.authorize_good_job_intake(digest text)
returns boolean language sql stable security definer set search_path='' as $$
  select public.resolve_website_intake(digest)='9ebb58cd-1ebb-41bd-9b6f-07883551cac9'::uuid is true
$$;

create or replace function public.submit_good_job_candidate(
  submission uuid, digest text, candidate_name text, candidate_email text,
  work_field text, work_region text, fingerprint text, cv_path text default null, cv_label text default null
)
returns text language plpgsql security definer set search_path='' as $$
declare
  org uuid;
  previous text;
  intake_actor uuid;
begin
  select c.organization_id,c.intake_actor into org,intake_actor from public.good_job_intake_config c
    where c.token_digest=digest and c.organization_id=public.resolve_website_intake(digest) for share;
  if not found then raise exception 'INTAKE_NOT_CONFIGURED'; end if;

  if submission is null or work_field is null or length(trim(work_field)) not between 1 and 160
    or work_region is null or length(trim(work_region)) not between 1 and 240
    or (cv_path is null) <> (cv_label is null)
    or (cv_path is not null and (split_part(cv_path,'/',1)<>org::text
      or split_part(cv_path,'/',2)<>submission::text
      or cv_path !~ '^[^/]+/[^/]+/intake-[0-9a-f-]{36}\.(pdf|docx|txt)$'
      or not exists(select 1 from storage.objects where bucket_id='organization-cvs' and name=cv_path)))
  then raise exception 'INVALID_INTAKE'; end if;

  perform pg_advisory_xact_lock(hashtextextended(submission::text,0));
  select i.fingerprint into previous from public.good_job_candidate_intake i
    join public.candidates c on c.id=i.candidate_id where i.candidate_id=submission and c.organization_id=org;
  if found then return case when previous=fingerprint then 'replayed' else 'conflict' end; end if;

  insert into public.candidates(id,organization_id,owner_id,created_by,full_name,email,visibility,desired_work_field,desired_work_region)
  values(submission,org,intake_actor,intake_actor,trim(candidate_name),lower(trim(candidate_email)),'shared',trim(work_field),trim(work_region))
  on conflict (organization_id,email_key) where email_key<>'' do nothing;
  if not found then return 'duplicate'; end if;

  insert into public.good_job_candidate_intake values(submission,fingerprint);
  if cv_path is not null then
    insert into public.candidate_documents(organization_id,candidate_id,object_path,label,uploaded_by)
    values(org,submission,cv_path,cv_label,intake_actor);
  end if;
  return 'created';
exception when unique_violation then
  return 'conflict';
end;
$$;

create function public.website_intake_settings(org uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not public.org_capability(org,'organization.manage') then raise exception 'NOT_PERMITTED' using errcode='42501'; end if;
  return (select jsonb_build_object('domain',c.integration,'active',public.resolve_website_intake(c.token_digest)=org)
    from public.good_job_intake_config c where c.organization_id=org);
end;
$$;

create function public.submit_website_candidate(
  expected_org uuid, submission uuid, digest text, candidate_name text, candidate_email text,
  work_field text, work_region text, fingerprint text, cv_path text default null, cv_label text default null
)
returns text language plpgsql security definer set search_path='' as $$
begin
  perform 1 from public.good_job_intake_config c where c.organization_id=expected_org and c.token_digest=digest for share;
  if not found then raise exception 'INTAKE_NOT_CONFIGURED'; end if;
  return public.submit_good_job_candidate(submission,digest,candidate_name,candidate_email,work_field,work_region,fingerprint,cv_path,cv_label);
end;
$$;

create function public.set_website_intake(org uuid, domain text, digest text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not public.org_capability(org,'organization.manage') then raise exception 'NOT_PERMITTED' using errcode='42501'; end if;
  if digest is null then
    delete from public.good_job_intake_config c where c.organization_id=org;
    return;
  end if;
  if not exists(select 1 from public.memberships m where m.organization_id=org
    and m.user_id=auth.uid() and m.status='active' and m.role='org_admin') then
    raise exception 'NOT_PERMITTED' using errcode='42501';
  end if;
  if domain is null or length(domain)>253 or lower(domain) !~ '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z0-9]([a-z0-9-]*[a-z0-9])?$' or digest !~ '^[0-9a-f]{64}$' then
    raise exception 'INVALID_CONNECTION' using errcode='22023';
  end if;
  insert into public.good_job_intake_config(organization_id,integration,token_digest,intake_actor)
  values(org,lower(domain),digest,auth.uid())
  on conflict (organization_id) do update set integration=excluded.integration, token_digest=excluded.token_digest, intake_actor=excluded.intake_actor;
end;
$$;

create function public.organization_website_intake(org uuid, amount integer default 25, start_at integer default 0)
returns table(id uuid,owner_id uuid,full_name text,email text,visibility text,created_at timestamptz)
language sql stable security definer set search_path='' as $$
  select c.id,c.owner_id,c.full_name,c.email,c.visibility,c.created_at
  from public.good_job_candidate_intake i join public.candidates c on c.id=i.candidate_id
  where c.organization_id=org and public.is_member(org) and public.can_read_candidate(c.id)
  order by c.created_at desc,c.id desc limit least(greatest(coalesce(amount,25),1),50) offset greatest(coalesce(start_at,0),0)
$$;

revoke all on function public.resolve_website_intake(text), public.website_intake_settings(uuid), public.set_website_intake(uuid,text,text), public.organization_website_intake(uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.resolve_website_intake(text) to service_role;
revoke all on function public.submit_website_candidate(uuid,uuid,text,text,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.submit_website_candidate(uuid,uuid,text,text,text,text,text,text,text,text) to service_role;
grant execute on function public.website_intake_settings(uuid), public.set_website_intake(uuid,text,text), public.organization_website_intake(uuid,integer,integer) to authenticated;
commit;
