begin;

alter table public.candidates
  add column desired_work_field text check (length(desired_work_field) <= 160),
  add column desired_work_region text check (length(desired_work_region) <= 240);

create table public.good_job_candidate_intake (
  candidate_id uuid primary key references public.candidates(id) on delete cascade,
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$')
);
alter table public.good_job_candidate_intake enable row level security;
revoke all on public.good_job_candidate_intake from public,anon,authenticated;

create table public.good_job_intake_config (
  integration text primary key check (integration='good-job.co.il'),
  token_digest text not null check (token_digest ~ '^[0-9a-f]{64}$'),
  intake_actor uuid not null references auth.users
);
alter table public.good_job_intake_config enable row level security;
revoke all on public.good_job_intake_config from public,anon,authenticated;

create function public.authorize_good_job_intake(digest text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.good_job_intake_config c
    join public.memberships m on m.user_id=c.intake_actor
    join public.organizations o on o.id=m.organization_id
    where c.token_digest=digest and o.id='9ebb58cd-1ebb-41bd-9b6f-07883551cac9'
      and o.kind='agency' and m.status='active' and m.role='org_admin')
$$;
revoke all on function public.authorize_good_job_intake(text) from public,anon,authenticated;
grant execute on function public.authorize_good_job_intake(text) to service_role;

create function public.good_job_form_candidate_ids()
returns setof uuid language sql stable set search_path='' as $$
  select candidate_id from public.good_job_candidate_intake
$$;
revoke all on function public.good_job_form_candidate_ids() from public,anon,authenticated;

create function public.submit_good_job_candidate(
  submission uuid, digest text, candidate_name text, candidate_email text,
  work_field text, work_region text, fingerprint text, cv_path text default null, cv_label text default null
)
returns text language plpgsql security definer set search_path='' as $$
declare
  org constant uuid := '9ebb58cd-1ebb-41bd-9b6f-07883551cac9';
  previous text;
  intake_actor uuid;
begin
  select c.intake_actor into intake_actor from public.good_job_intake_config c
    where c.token_digest=digest and public.authorize_good_job_intake(digest) for share;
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
  select i.fingerprint into previous from public.good_job_candidate_intake i where i.candidate_id=submission;
  if found then
    return case when previous=fingerprint then 'replayed' else 'conflict' end;
  end if;

  insert into public.candidates(id,organization_id,owner_id,created_by,full_name,email,visibility,desired_work_field,desired_work_region)
  values(submission,org,intake_actor,intake_actor,trim(candidate_name),lower(trim(candidate_email)),'shared',trim(work_field),trim(work_region))
  on conflict do nothing;
  if not found then return 'duplicate'; end if;

  insert into public.good_job_candidate_intake values(submission,fingerprint);
  if cv_path is not null then
    insert into public.candidate_documents(organization_id,candidate_id,object_path,label,uploaded_by)
    values(org,submission,cv_path,cv_label,intake_actor);
  end if;
  return 'created';
end;
$$;
revoke all on function public.submit_good_job_candidate(uuid,text,text,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.submit_good_job_candidate(uuid,text,text,text,text,text,text,text,text) to service_role;

-- Intake records have the same private discovery boundary as the agency's Civi cards.
do $$
declare
  definition text := pg_get_functiondef('public.consented_candidate_ids(uuid)'::regprocedure);
  anchor text := 'and public.can_read_candidate(candidate.id)';
begin
  if length(definition)-length(replace(definition,anchor,''))<>length(anchor) then
    raise exception 'Unexpected candidate consent definition';
  end if;
  execute replace(definition,anchor,anchor || ' and candidate.id not in (select public.good_job_form_candidate_ids())');

  definition := pg_get_functiondef('public.search_good_job_workspace_pool(uuid,jsonb,integer)'::regprocedure);
  anchor := 'or c.id in (select public.good_job_civi_candidate_ids($1))';
  if length(definition)-length(replace(definition,anchor,''))<>length(anchor) then
    raise exception 'Unexpected Good Job workspace definition';
  end if;
  execute replace(definition,anchor,anchor || ' or c.id in (select public.good_job_form_candidate_ids())');
end;
$$;

commit;
