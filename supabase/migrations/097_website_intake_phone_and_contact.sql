begin;

create function public.submit_website_candidate_v2(
  expected_org uuid, submission uuid, digest text, candidate_name text, candidate_email text,
  work_field text, work_region text, fingerprint text, cv_path text default null, cv_label text default null, candidate_phone text default null, contact_form boolean default false
)
returns text language plpgsql security definer set search_path='' as $$
declare
  org uuid;
  previous text;
  intake_actor uuid;
begin
  select c.organization_id,c.intake_actor into org,intake_actor from public.good_job_intake_config c
    where c.token_digest=digest and c.organization_id=expected_org and c.organization_id=public.resolve_website_intake(digest) for share;
  if not found then raise exception 'INTAKE_NOT_CONFIGURED'; end if;

  if submission is null or contact_form is null
    or (not contact_form and (work_field is null or length(trim(work_field)) not between 1 and 160
      or work_region is null or length(trim(work_region)) not between 1 and 240))
    or (contact_form and (work_field is not null or work_region is not null or cv_path is not null))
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

  insert into public.candidates(id,organization_id,owner_id,created_by,full_name,email,phone,visibility,desired_work_field,desired_work_region)
  values(submission,org,intake_actor,intake_actor,trim(candidate_name),lower(trim(candidate_email)),coalesce(trim(candidate_phone),''),'shared',trim(work_field),trim(work_region))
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
when raise_exception then
  if sqlerrm = 'INVALID_PHONE' then return 'invalid_phone'; end if;
  raise;
end;
$$;

revoke all on function public.submit_website_candidate_v2(uuid,uuid,text,text,text,text,text,text,text,text,text,boolean) from public, anon, authenticated;
grant execute on function public.submit_website_candidate_v2(uuid,uuid,text,text,text,text,text,text,text,text,text,boolean) to service_role;

commit;
