begin;

-- A separate, explicitly published summary. Organization profiles and files
-- are never inputs to this public directory.
create table public.candidate_public_summaries (
  user_id uuid primary key references auth.users on delete cascade,
  role_code text not null check (role_code in (
    'ceo', 'coo', 'cfo', 'cto', 'chief-of-staff', 'branch-manager', 'accountant',
    'payroll', 'controller', 'assistant-controller', 'finance-manager', 'financial-analyst', 'fp-and-a', 'cpa',
    'collections', 'treasurer', 'frontend', 'backend', 'fullstack', 'software-engineer', 'mobile',
    'qa', 'qa-automation', 'software-architect', 'engineering-manager', 'tech-lead', 'devops', 'sre',
    'system-admin', 'it-support', 'network', 'cyber', 'ciso', 'it-manager', 'cloud',
    'data-analyst', 'data-scientist', 'machine-learning', 'data-engineer', 'bi', 'dba', 'product-manager',
    'product-owner', 'product-director', 'ux-ui', 'ux-research', 'graphic-design', 'sales-rep', 'field-sales',
    'account-executive', 'account-manager', 'sales-manager', 'business-development', 'sdr', 'partnerships', 'marketing-manager',
    'performance', 'seo', 'content', 'social', 'brand', 'growth', 'crm-marketing',
    'customer-service', 'customer-success', 'technical-support', 'service-manager', 'call-center', 'recruiter', 'hr-manager',
    'hrbp', 'sourcer', 'learning', 'operations-manager', 'logistics', 'warehouse', 'warehouse-manager',
    'procurement', 'supply-chain', 'import-export', 'project-manager', 'back-office', 'secretary', 'reception',
    'assistant', 'office-manager', 'mechanical', 'electrical', 'industrial', 'production', 'production-manager',
    'quality', 'technician', 'electrician', 'civil-engineer', 'site-manager', 'real-estate', 'architect',
    'nurse', 'physician', 'pharmacist', 'caregiver', 'teacher', 'trainer', 'kindergarten',
    'lawyer', 'legal-counsel', 'compliance', 'driver', 'truck-driver', 'courier', 'cook',
    'waiter', 'store-manager', 'cashier', 'security-guard', 'cleaner'
  )),
  region_code text not null check (region_code in (
    'tel-aviv', 'center', 'sharon', 'shfela', 'jerusalem', 'haifa', 'north', 'south', 'judea'
  )),
  experience_band text not null check (experience_band in ('undisclosed', 'entry', 'one-to-three', 'four-to-six', 'seven-plus')),
  consent_version text not null,
  published_at timestamptz not null default now()
);
alter table public.candidate_public_summaries enable row level security;
revoke all on public.candidate_public_summaries from public, anon, authenticated;
create index candidate_public_summaries_search_idx
  on public.candidate_public_summaries (role_code, region_code, experience_band);

create function public.my_candidate_public_summary()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'role_code', summary.role_code, 'region_code', summary.region_code, 'experience_band', summary.experience_band
  )
  from public.candidate_public_summaries summary
  join public.verified_candidate_registrations account on account.id = summary.user_id
  where summary.user_id = auth.uid() and summary.consent_version = '2026-12-07-public-v1';
$$;

create function public.publish_my_candidate_public_summary(role_code text, region_code text, experience_band text, consent_version text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null or not exists (select 1 from public.verified_candidate_registrations where id = actor) then
    raise exception 'VERIFIED_CANDIDATE_REQUIRED' using errcode = '42501';
  end if;
  if $4 is distinct from '2026-12-07-public-v1' then
    raise exception 'PUBLIC_CONSENT_REQUIRED' using errcode = '22023';
  end if;
  insert into public.candidate_public_summaries (user_id, role_code, region_code, experience_band, consent_version)
  values (actor, $1, $2, $3, $4)
  on conflict (user_id) do update
    set role_code = excluded.role_code, region_code = excluded.region_code,
        experience_band = excluded.experience_band, consent_version = excluded.consent_version, published_at = now();
end;
$$;

create function public.search_candidate_public_summaries(role_code text, region_code text default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'role_code', match.role_code, 'region_code', match.region_code, 'experience_band', match.experience_band
  )), '[]'::jsonb)
  from (
    select summary.role_code, summary.region_code, summary.experience_band
    from public.candidate_public_summaries summary
    join public.verified_candidate_registrations account on account.id = summary.user_id
    where summary.role_code = $1 and ($2 is null or summary.region_code = $2)
      and summary.consent_version = '2026-12-07-public-v1'
    order by summary.region_code, summary.experience_band
    limit 12
  ) as match;
$$;

revoke all on function public.my_candidate_public_summary(),
  public.publish_my_candidate_public_summary(text,text,text,text), public.search_candidate_public_summaries(text,text)
  from public, anon, authenticated;
grant execute on function public.my_candidate_public_summary(),
  public.publish_my_candidate_public_summary(text,text,text,text) to authenticated;
grant execute on function public.search_candidate_public_summaries(text,text) to anon, authenticated;

commit;
