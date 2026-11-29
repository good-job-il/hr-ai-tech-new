begin;

alter table public.applications
  alter column candidate_id drop not null,
  add column guest_email text,
  add constraint application_identity check (candidate_id is not null or guest_email is not null),
  add constraint application_guest_email_length check (length(guest_email) between 3 and 254);
alter table public.applications drop constraint applications_cover_letter_check;
alter table public.applications add constraint applications_cover_letter_check
  check (length(trim(cover_letter)) <= 5000 and (guest_email is not null or length(trim(cover_letter)) >= 1));

create table public.guest_application_files (
  application_id uuid primary key references public.applications on delete cascade,
  receipt_hash bytea not null unique,
  contents bytea not null check (octet_length(contents) between 5 and 5242880)
);
alter table public.guest_application_files enable row level security;
revoke all on public.guest_application_files from public, anon, authenticated;
create index guest_application_email_time on public.applications (guest_email, created_at)
  where guest_email is not null;
create index guest_application_job_time on public.applications (job_id, created_at)
  where guest_email is not null and job_id is not null;
create index guest_application_external_time on public.applications (external_job_id, created_at)
  where guest_email is not null and external_job_id is not null;

create or replace function public.require_application_contact() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.candidate_id is null and new.guest_email is not null then return new; end if;
  if not exists(select 1 from public.account_settings a where a.user_id=new.candidate_id and public.valid_account_phone(a.contact_phone))
     and not exists(select 1 from public.candidate_profiles p where p.user_id=new.candidate_id and public.valid_account_phone(p.phone))
  then raise exception 'APPLICATION_CONTACT_PHONE_REQUIRED'; end if;
  return new;
end $$;

create or replace function public.application_task_automation() returns trigger
language plpgsql security definer set search_path='' as $$
declare org uuid; job_title text; actor uuid;
begin
  select organization_id,title into org,job_title from public.jobs where id=new.job_id;
  if org is not null and exists(select 1 from public.automation_rules where organization_id=org and create_task_on_application) then
    actor := coalesce(new.candidate_id, (
      select user_id from public.memberships
      where organization_id=org and status='active' and role in ('org_admin','recruitment_manager','hr_manager')
      order by (role='org_admin') desc, user_id limit 1
    ));
    if actor is not null then
      insert into public.recruitment_tasks(organization_id,created_by,title,application_id)
      values(org,actor,left('New application: '||job_title,240),new.id) on conflict(application_id) do nothing;
    end if;
  end if;
  return new;
end $$;

create or replace function public.notify_scoped_application_event() returns trigger
language plpgsql security definer set search_path='' as $$
declare recipient uuid; app public.applications;
begin
  if tg_table_name='applications' then
    if tg_op='INSERT' then
      if new.external_job_id is not null then
        for recipient in select user_id from public.platform_admins loop
          insert into public.notifications(user_id,application_id,kind) values(recipient,new.id,'new_application');
        end loop;
      else
        for recipient in select m.user_id from public.memberships m
          join public.jobs j on j.organization_id=m.organization_id join public.organizations o on o.id=j.organization_id
          where j.id=new.job_id and m.status='active' and
            (m.role in ('org_admin','recruitment_manager','hr_manager') or (o.kind='employer' and m.role='internal_coordinator'))
        loop
          insert into public.notifications(user_id,application_id,kind) values(recipient,new.id,'new_application');
        end loop;
      end if;
    elsif old.status<>new.status and new.candidate_id is not null then
      insert into public.notifications(user_id,application_id,kind) values(new.candidate_id,new.id,'status_changed');
    end if;
  else
    select * into app from public.applications where id=new.application_id;
    if app.candidate_id is not null then
      insert into public.notifications(user_id,application_id,kind) values(app.candidate_id,app.id,'interview_scheduled');
    end if;
  end if;
  return new;
end $$;

create or replace function public.cancel_interview(interview uuid) returns void
language plpgsql security definer set search_path='' as $$
declare app uuid;
begin
  select application_id into strict app from public.interviews where id=interview;
  if not public.can_manage_application(app) then raise exception 'Not permitted'; end if;
  update public.interviews set cancelled_at=now() where id=interview and cancelled_at is null;
  if found then
    insert into public.notifications(user_id,application_id,kind)
    select candidate_id,id,'interview_cancelled' from public.applications where id=app and candidate_id is not null;
  end if;
end $$;

create function public.submit_guest_application(vacancy uuid, is_external boolean, contact_email text, cv_base64 text, receipt uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare email text:=lower(trim(contact_email)); file_bytes bytea; application uuid;
        claim_hash bytea:=sha256(uuid_send(receipt));
begin
  if vacancy is null or is_external is null or receipt is null or email is null
     or length(email)>254 or email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'INVALID_GUEST_APPLICATION';
  end if;

  -- Use separate advisory lock namespaces and a fixed lock order for concurrent retries.
  perform pg_advisory_xact_lock(7501,hashtext(vacancy::text));
  perform pg_advisory_xact_lock(7502,hashtext(email));
  select a.id into application from public.guest_application_files f join public.applications a on a.id=f.application_id
    where f.receipt_hash=claim_hash and a.guest_email=email
      and case when is_external then a.external_job_id=vacancy else a.job_id=vacancy end;
  if found then return application; end if;

  if is_external then
    perform 1 from public.external_jobs j where j.id=vacancy and j.status='active' and j.publication_status='published'
      and j.verified_at<=now()+interval '5 minutes' for share;
  else
    perform 1 from public.jobs j join public.organizations o on o.id=j.organization_id
      where j.id=vacancy and j.status='open' and j.is_public and not o.is_test for share of j,o;
  end if;
  if not found then raise exception 'JOB_UNAVAILABLE'; end if;

  if (select count(*) from public.applications a where a.guest_email=email and a.created_at>now()-interval '1 hour') >= 10
     or (select count(*) from public.applications a where a.guest_email is not null and a.created_at>now()-interval '1 minute'
         and case when is_external then a.external_job_id=vacancy else a.job_id=vacancy end) >= 60
  then raise exception 'GUEST_RATE_LIMIT'; end if;

  if cv_base64 is null or length(cv_base64)>6990508 then raise exception 'INVALID_GUEST_CV'; end if;
  file_bytes:=decode(cv_base64,'base64');
  if octet_length(file_bytes)>5242880 or substring(file_bytes from 1 for 5)<>decode('255044462d','hex') then
    raise exception 'INVALID_GUEST_CV';
  end if;

  insert into public.applications(job_id,external_job_id,guest_email,cover_letter)
    values(case when not is_external then vacancy end,case when is_external then vacancy end,email,'')
    returning id into application;
  insert into public.guest_application_files values(application,claim_hash,file_bytes);
  return application;
end $$;

create function public.claim_guest_application(application uuid, receipt uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); address text; requested public.applications;
begin
  select lower(trim(u.email)) into address from auth.users u
    where u.id=actor and u.email_confirmed_at is not null and u.deleted_at is null
      and coalesce(u.raw_user_meta_data->>'account_type','candidate')='candidate'
      and not exists(select 1 from public.memberships m where m.user_id=u.id and m.status='active');
  if address is null then return false; end if;
  select a.* into requested from public.applications a join public.guest_application_files f on f.application_id=a.id
    where a.id=application and a.guest_email=address and f.receipt_hash=sha256(uuid_send(receipt)) for update of a;
  if not found then return false; end if;
  if requested.candidate_id is not null then return requested.candidate_id=actor; end if;
  update public.applications set candidate_id=actor where id=requested.id;
  return true;
exception when unique_violation then
  raise exception 'GUEST_APPLICATION_ALREADY_IN_ACCOUNT';
end $$;

create function public.read_guest_application_cv(application uuid) returns text
language sql stable security definer set search_path='' as $$
  select translate(encode(f.contents,'base64'),chr(10),'')
  from public.guest_application_files f join public.applications a on a.id=f.application_id
  left join public.jobs j on j.id=a.job_id
  where a.id=application and auth.uid() is not null and (
    a.candidate_id=auth.uid() or
    (public.can_manage_application(a.id) and
      (a.external_job_id is not null and public.is_platform_admin() or public.org_capability(j.organization_id,'cv.download')))
  )
$$;

revoke all on function public.submit_guest_application(uuid,boolean,text,text,uuid),
  public.claim_guest_application(uuid,uuid), public.read_guest_application_cv(uuid) from public, anon, authenticated;
grant execute on function public.submit_guest_application(uuid,boolean,text,text,uuid) to anon;
grant execute on function public.claim_guest_application(uuid,uuid), public.read_guest_application_cv(uuid) to authenticated;

commit;
