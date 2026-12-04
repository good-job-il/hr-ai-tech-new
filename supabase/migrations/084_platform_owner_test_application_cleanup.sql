begin;

create table public.test_application_cleanup_owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null references auth.users(id) on delete cascade
);
alter table public.test_application_cleanup_owner enable row level security;
revoke all on public.test_application_cleanup_owner from public, anon, authenticated;

create function public.can_delete_test_application(application uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists (
    select 1
    from public.test_application_cleanup_owner o
    join public.applications a on a.id=application
    where o.user_id=auth.uid() and a.is_test and a.job_id is not null
      and public.can_manage_application(a.id)
  )
$$;

create function public.delete_test_application(application uuid) returns void
language plpgsql security definer set search_path='' as $$
declare organization uuid;
begin
  select j.organization_id into organization
  from public.applications a join public.jobs j on j.id=a.job_id
  where a.id=application and public.can_delete_test_application(a.id)
  for update of a;
  if not found then raise exception 'Not permitted' using errcode='42501'; end if;

  delete from public.application_internal_notes where application_id=application;
  delete from public.application_messages where application_id=application;
  delete from public.application_activity where application_id=application;
  delete from public.interviews where application_id=application;
  delete from public.notifications where application_id=application;
  delete from public.recruitment_tasks where application_id=application;
  delete from public.applications where id=application and is_test;

  insert into public.management_audit(organization_id,actor_id,entity_type,entity_id,action,details)
  values(organization,auth.uid(),'applications',application,'test_application_deleted','{}');
end;
$$;

revoke all on function public.can_delete_test_application(uuid), public.delete_test_application(uuid) from public, anon, authenticated;
grant execute on function public.can_delete_test_application(uuid), public.delete_test_application(uuid) to authenticated;
commit;
