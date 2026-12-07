begin;

create table public.recruitment_team_views (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations on delete cascade,
  name text not null check (name=btrim(name) and length(name) between 1 and 80),
  stage text not null default '' check (stage in ('','submitted','reviewing','interview','offer','hired','rejected','withdrawn')),
  rank_by_match boolean not null default false,
  columns text[] not null check (
    cardinality(columns) between 1 and 6
    and array_position(columns,null) is null
    and columns <@ array['applicant','stage','assignee','next_action','source','received']
    and columns[1]='applicant'
  ),
  created_at timestamptz not null default now()
);

create unique index recruitment_team_views_name
  on public.recruitment_team_views (organization_id,lower(name));

alter table public.recruitment_team_views enable row level security;
revoke all on public.recruitment_team_views from public,anon,authenticated;
grant select,insert,delete on public.recruitment_team_views to authenticated;
grant update (name,stage,rank_by_match,columns) on public.recruitment_team_views to authenticated;

create policy recruitment_team_views_read on public.recruitment_team_views
  for select to authenticated using (public.is_member(organization_id));
create policy recruitment_team_views_manage on public.recruitment_team_views
  for all to authenticated
  using (public.org_capability(organization_id,'team.configure'))
  with check (public.org_capability(organization_id,'team.configure'));

notify pgrst,'reload schema';
commit;
