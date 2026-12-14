begin;
create table public.candidate_preferred_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  primary_role text not null default '' check (char_length(primary_role)<=120),
  additional_roles varchar(120)[] not null default '{}' check (cardinality(additional_roles)<=10 and array_position(additional_roles,null) is null)
);
alter table public.candidate_preferred_roles enable row level security;
revoke all on public.candidate_preferred_roles from public,anon,authenticated;
grant select,insert,update on public.candidate_preferred_roles to authenticated;
create policy own_candidate_preferred_roles on public.candidate_preferred_roles
  for all to authenticated using (user_id=auth.uid()) with check (
    user_id=auth.uid() and exists(select 1 from public.candidate_profiles p where p.user_id=auth.uid())
  );
commit;
