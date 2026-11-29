begin;
create table public.recruitment_review_marks (
  organization_id uuid not null references public.organizations on delete cascade,
  reader_id uuid not null default auth.uid() references auth.users on delete cascade,
  record_id uuid not null,
  manual boolean not null,
  reviewed_at timestamptz not null default now(),
  primary key(organization_id,reader_id,record_id,manual)
);
alter table public.recruitment_review_marks enable row level security;
revoke all on public.recruitment_review_marks from public,anon,authenticated;
grant select on public.recruitment_review_marks to authenticated;
grant insert(organization_id,record_id,manual) on public.recruitment_review_marks to authenticated;
create policy recruitment_review_read on public.recruitment_review_marks for select to authenticated
using (reader_id=auth.uid() and public.is_member(organization_id));
create policy recruitment_review_insert on public.recruitment_review_marks for insert to authenticated
with check (reader_id=auth.uid() and public.org_capability(organization_id,'candidates.write') and (
  (manual and exists(select from public.candidate_placements p where p.id=record_id and p.organization_id=recruitment_review_marks.organization_id))
  or (not manual and exists(select from public.applications a join public.jobs j on j.id=a.job_id
      where a.id=record_id and j.organization_id=recruitment_review_marks.organization_id))
));
commit;
