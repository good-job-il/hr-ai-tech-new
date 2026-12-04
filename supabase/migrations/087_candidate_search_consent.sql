begin;

create table public.candidate_search_consent (
  user_id uuid primary key references auth.users on delete cascade,
  verified_email text not null,
  policy_version text not null,
  accepted_at timestamptz not null,
  revoked_at timestamptz
);
alter table public.candidate_search_consent enable row level security;
revoke all on public.candidate_search_consent from public, anon, authenticated;

create table public.candidate_search_consent_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  policy_version text not null,
  accepted boolean not null,
  recorded_at timestamptz not null default now()
);
alter table public.candidate_search_consent_events enable row level security;
revoke all on public.candidate_search_consent_events from public, anon, authenticated;

create table public.candidate_search_consent_records (
  user_id uuid not null references public.candidate_search_consent on delete cascade,
  candidate_id uuid not null references public.candidates on delete cascade,
  primary key (user_id, candidate_id)
);
create index candidate_search_consent_records_candidate_idx
  on public.candidate_search_consent_records(candidate_id);
alter table public.candidate_search_consent_records enable row level security;
revoke all on public.candidate_search_consent_records from public, anon, authenticated;

create function public.my_candidate_search_consent()
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.candidate_search_consent as consent
    join auth.users as account on account.id=consent.user_id
    where account.id=auth.uid() and account.email_confirmed_at is not null
      and lower(trim(account.email))=consent.verified_email
      and consent.policy_version='2026-12-04' and consent.revoked_at is null
  );
$$;

create function public.accept_my_candidate_search_consent(version text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  verified_email text;
begin
  if actor is null or version is distinct from '2026-12-04' then
    raise exception 'INVALID_CONSENT_REQUEST' using errcode='22023';
  end if;
  select lower(trim(account.email)) into verified_email
  from auth.users as account where account.id=actor and account.email_confirmed_at is not null;
  if coalesce(verified_email,'')='' then
    raise exception 'EMAIL_CONFIRMATION_REQUIRED' using errcode='42501';
  end if;

  insert into public.candidate_search_consent(user_id,verified_email,policy_version,accepted_at)
  values(actor,verified_email,version,now())
  on conflict(user_id) do update
    set verified_email=excluded.verified_email,policy_version=excluded.policy_version,accepted_at=excluded.accepted_at
    where candidate_search_consent.revoked_at is null
      and (candidate_search_consent.verified_email,candidate_search_consent.policy_version)
          is distinct from (excluded.verified_email,excluded.policy_version);
  if not found then
    return public.my_candidate_search_consent();
  end if;

  delete from public.candidate_search_consent_records where user_id=actor;
  insert into public.candidate_search_consent_records(user_id,candidate_id)
    select actor,candidate.id from public.candidates as candidate
    where candidate.email_key=verified_email and candidate.merged_into is null;
  insert into public.candidate_search_consent_events(user_id,policy_version,accepted) values(actor,version,true);
  return true;
end;
$$;

create index if not exists candidates_search_consent_email_idx
  on public.candidates(email_key)
  where merged_into is null and email_key<>'';

create function public.consented_candidate_ids(org uuid)
returns setof uuid language sql stable security definer set search_path='' as $$
  select candidate.id
  from public.candidate_search_consent_records as linked
  join public.candidates as candidate on candidate.id=linked.candidate_id
  join public.candidate_search_consent as consent on consent.user_id=linked.user_id
  join auth.users as account on account.id=consent.user_id
  where (org is null or candidate.organization_id=org) and public.is_member(candidate.organization_id)
    and candidate.merged_into is null
    and consent.revoked_at is null and consent.policy_version='2026-12-04'
    and account.email_confirmed_at is not null and lower(trim(account.email))=consent.verified_email
    and candidate.email_key=consent.verified_email
    and public.can_read_candidate(candidate.id);
$$;

revoke all on function public.my_candidate_search_consent(),public.accept_my_candidate_search_consent(text),public.consented_candidate_ids(uuid) from public,anon;
grant execute on function public.my_candidate_search_consent(),public.accept_my_candidate_search_consent(text),public.consented_candidate_ids(uuid) to authenticated;

-- Retain the current search and sort implementation and insert its visibility
-- predicate before either the total or result page is calculated.
do $$
declare
  definition text := pg_get_functiondef('public.search_candidate_pool(uuid,jsonb,integer)'::regprocedure);
  match text := 'c.organization_id=$1 and c.merged_into is null';
begin
  if length(definition)-length(replace(definition,match,'')) <> length(match) then
    raise exception 'Unexpected candidate search definition';
  end if;
  execute replace(definition,match,match || '
    and ((select public.is_platform_admin()) or c.id in (select public.consented_candidate_ids($1)))');
end;
$$;

create or replace function public.export_candidates(org uuid)
returns table(id uuid,full_name text,email text,phone text,visibility text,created_at timestamptz)
language plpgsql security definer set search_path='' as $$
begin
  if not public.org_capability(org,'candidates.export') then raise exception 'Not permitted'; end if;
  insert into public.management_audit(organization_id,actor_id,entity_type,action)
  values(org,auth.uid(),'candidates','export');
  return query select c.id,c.full_name,c.email,c.phone,c.visibility,c.created_at
    from public.candidates c where c.organization_id=org and c.merged_into is null
      and public.can_read_candidate(c.id)
      and ((select public.is_platform_admin()) or c.id in (select public.consented_candidate_ids(org)))
    order by c.full_name,c.id;
end;
$$;

do $$
declare
  definition text := pg_get_functiondef('public.suspected_candidate_duplicates(uuid)'::regprocedure);
  anchor text := 'where a.organization_id=org';
begin
  if length(definition)-length(replace(definition,anchor,'')) <> length(anchor) then
    raise exception 'Unexpected candidate duplicate search definition';
  end if;
  execute replace(definition,anchor,anchor || '
    and ((select public.is_platform_admin()) or (
      a.id in (select public.consented_candidate_ids(org)) and b.id in (select public.consented_candidate_ids(org))
    ))');
end;
$$;

commit;
