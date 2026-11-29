begin;

create table public.organization_job_working_copies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations on delete cascade,
  created_by uuid not null default auth.uid() references auth.users,
  kind text not null check (kind in ('draft','template')),
  name text not null check (length(btrim(name)) between 1 and 120),
  fields jsonb not null check (jsonb_typeof(fields)='object' and octet_length(fields::text)<=160000),
  revision integer not null default 1 check (revision>0),
  updated_at timestamptz not null default now()
);
create index organization_job_working_copies_org on public.organization_job_working_copies(organization_id,updated_at desc);
alter table public.organization_job_working_copies enable row level security;
revoke all on public.organization_job_working_copies from public,anon,authenticated;
grant select,insert on public.organization_job_working_copies to authenticated;
grant update (name,fields,revision,updated_at) on public.organization_job_working_copies to authenticated;
create policy job_working_copy_read on public.organization_job_working_copies for select to authenticated
using (public.org_capability(organization_id,'jobs.manage'));
create policy job_working_copy_insert on public.organization_job_working_copies for insert to authenticated
with check (created_by=auth.uid() and public.org_capability(organization_id,'jobs.manage'));
create policy job_working_copy_update on public.organization_job_working_copies for update to authenticated
using (public.org_capability(organization_id,'jobs.manage'))
with check (public.org_capability(organization_id,'jobs.manage'));

commit;
