-- Saved public searches and their in-app alerts are private to the account.
begin;

create table public.candidate_job_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  filters jsonb not null check (jsonb_typeof(filters) = 'object' and octet_length(filters::text) <= 2048),
  alerts_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  unique(user_id, filters)
);

create table public.candidate_job_search_matches (
  search_id uuid not null references public.candidate_job_searches on delete cascade,
  job_id uuid not null,
  external boolean not null,
  notified_at timestamptz,
  read_at timestamptz,
  primary key(search_id, job_id, external)
);

alter table public.candidate_job_searches enable row level security;
alter table public.candidate_job_search_matches enable row level security;
revoke all on public.candidate_job_searches, public.candidate_job_search_matches from public, anon, authenticated;
grant select, delete on public.candidate_job_searches to authenticated;
grant update(alerts_enabled) on public.candidate_job_searches to authenticated;
grant select on public.candidate_job_search_matches to authenticated;
grant update(read_at) on public.candidate_job_search_matches to authenticated;

create policy own_job_search on public.candidate_job_searches for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy own_job_search_matches on public.candidate_job_search_matches for all to authenticated
  using (exists (select 1 from public.candidate_job_searches s where s.id = search_id and s.user_id = auth.uid()))
  with check (exists (select 1 from public.candidate_job_searches s where s.id = search_id and s.user_id = auth.uid()));

-- Supply the currently matching public jobs as a baseline, atomically with creation.
create function public.save_candidate_job_search(search_filters jsonb, baseline jsonb, enable_alerts boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := auth.uid(); saved_id uuid;
begin
  if owner_id is null then raise exception 'Not permitted'; end if;
  if jsonb_typeof(baseline) is distinct from 'array' or jsonb_array_length(baseline)>10000
  then raise exception 'Invalid baseline'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner_id::text, 0));
  select s.id into saved_id from public.candidate_job_searches s where s.user_id=owner_id and s.filters=search_filters;
  if found then return saved_id; end if;
  if (select count(*) from public.candidate_job_searches where user_id=owner_id) >= 20
  then raise exception 'Saved search limit'; end if;
  insert into public.candidate_job_searches(user_id, filters, alerts_enabled)
  values(owner_id, search_filters, enable_alerts) returning id into saved_id;
  insert into public.candidate_job_search_matches(search_id, job_id, external)
  select distinct saved_id, c.id, c.external
  from jsonb_to_recordset(baseline) as b(id uuid, external boolean)
  join public.public_job_catalog c on c.id=b.id and c.external=b.external
  on conflict do nothing;
  return saved_id;
end;
$$;

-- The browser shares the same actual filter matcher as the catalogue. The server
-- accepts only currently public jobs and writes once per user-owned search/job.
create function public.sync_candidate_job_search(search_id uuid, matches jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare enabled boolean;
begin
  select s.alerts_enabled into enabled
  from public.candidate_job_searches s where s.id=$1 and s.user_id=auth.uid() for update;
  if not found then raise exception 'Not permitted'; end if;
  if not enabled then return; end if;
  if jsonb_typeof(matches) is distinct from 'array' or jsonb_array_length(matches)>10000
  then raise exception 'Invalid matches'; end if;
  insert into public.candidate_job_search_matches(search_id, job_id, external, notified_at)
  select distinct $1, c.id, c.external, statement_timestamp()
  from jsonb_to_recordset(matches) as m(id uuid, external boolean)
  join public.public_job_catalog c on c.id=m.id and c.external=m.external
  on conflict do nothing;
end;
$$;

revoke all on function public.save_candidate_job_search(jsonb,jsonb,boolean),
  public.sync_candidate_job_search(uuid,jsonb) from public, anon;
grant execute on function public.save_candidate_job_search(jsonb,jsonb,boolean),
  public.sync_candidate_job_search(uuid,jsonb) to authenticated;

commit;
