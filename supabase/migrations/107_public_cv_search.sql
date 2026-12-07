begin;

alter table public.candidate_public_summaries
  add column previous_role_codes text[] not null default '{}',
  add column skill_codes text[] not null default '{}',
  add column employer_codes text[] not null default '{}',
  add column education_code text,
  add column cv_consent_version text;

create function public.public_cv_allowed_codes(kind text)
returns text[] language sql immutable set search_path = '' as $$
  select case $1
    when 'role' then array['ceo', 'coo', 'cfo', 'cto', 'chief-of-staff', 'branch-manager', 'accountant', 'payroll', 'controller', 'assistant-controller', 'finance-manager', 'financial-analyst', 'fp-and-a', 'cpa', 'collections', 'treasurer', 'frontend', 'backend', 'fullstack', 'software-engineer', 'mobile', 'qa', 'qa-automation', 'software-architect', 'engineering-manager', 'tech-lead', 'devops', 'sre', 'system-admin', 'it-support', 'network', 'cyber', 'ciso', 'it-manager', 'cloud', 'data-analyst', 'data-scientist', 'machine-learning', 'data-engineer', 'bi', 'dba', 'product-manager', 'product-owner', 'product-director', 'ux-ui', 'ux-research', 'graphic-design', 'sales-rep', 'field-sales', 'account-executive', 'account-manager', 'sales-manager', 'business-development', 'sdr', 'partnerships', 'marketing-manager', 'performance', 'seo', 'content', 'social', 'brand', 'growth', 'crm-marketing', 'customer-service', 'customer-success', 'technical-support', 'service-manager', 'call-center', 'recruiter', 'hr-manager', 'hrbp', 'sourcer', 'learning', 'operations-manager', 'logistics', 'warehouse', 'warehouse-manager', 'procurement', 'supply-chain', 'import-export', 'project-manager', 'back-office', 'secretary', 'reception', 'assistant', 'office-manager', 'mechanical', 'electrical', 'industrial', 'production', 'production-manager', 'quality', 'technician', 'electrician', 'civil-engineer', 'site-manager', 'real-estate', 'architect', 'nurse', 'physician', 'pharmacist', 'caregiver', 'teacher', 'trainer', 'kindergarten', 'lawyer', 'legal-counsel', 'compliance', 'driver', 'truck-driver', 'courier', 'cook', 'waiter', 'store-manager', 'cashier', 'security-guard', 'cleaner']
    when 'skill' then array['excel', 'sap', 'priority', 'sql', 'power-bi', 'python', 'javascript', 'typescript', 'react', 'java', 'aws', 'azure', 'docker', 'figma', 'salesforce', 'hubspot', 'payroll', 'bookkeeping', 'financial-reporting', 'budgeting', 'team-management', 'project-management', 'customer-service', 'logistics', 'inventory', 'procurement', 'forklift', 'quality-control', 'technical-support', 'recruitment']
    when 'employer' then array['maccabi-health', 'clalit', 'leumit', 'meuhedet', 'hazi-hinam', 'mei-eden', 'shufersal', 'rami-levy', 'super-pharm', 'strauss', 'tnuva', 'teva', 'bezeq', 'partner', 'cellcom', 'bank-hapoalim', 'bank-leumi', 'discount-bank', 'mizrahi-tefahot', 'intel', 'microsoft', 'google', 'elbit', 'israel-railways', 'israel-post']
    when 'education' then array['secondary', 'certificate', 'associate', 'bachelor', 'master', 'doctorate']
    else array[]::text[]
  end;
$$;

create function public.my_candidate_public_cv_summary()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'role_code', s.role_code, 'region_code', s.region_code, 'experience_band', s.experience_band,
    'previous_role_codes', s.previous_role_codes, 'skill_codes', s.skill_codes,
    'employer_codes', s.employer_codes, 'education_code', coalesce(s.education_code, '')
  )
  from public.candidate_public_summaries s
  join public.verified_candidate_registrations a on a.id = s.user_id
  where s.user_id = auth.uid() and s.consent_version = '2026-12-07-public-v1';
$$;

create function public.publish_my_candidate_cv_summary(
  role_code text, region_code text, experience_band text, previous_role_codes text[],
  skill_codes text[], employer_codes text[], education_code text, consent_version text
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if $8 is distinct from '2026-12-08-public-cv-v1' then
    raise exception 'PUBLIC_CV_CONSENT_REQUIRED' using errcode = '22023';
  end if;
  if not coalesce(cardinality($4) <= 3 and $4 <@ public.public_cv_allowed_codes('role'), false)
    or not coalesce(cardinality($5) <= 8 and $5 <@ public.public_cv_allowed_codes('skill'), false)
    or not coalesce(cardinality($6) <= 3 and $6 <@ public.public_cv_allowed_codes('employer'), false)
    or (nullif($7, '') is not null and $7 <> all(public.public_cv_allowed_codes('education'))) then
    raise exception 'INVALID_PUBLIC_CV_CODES' using errcode = '22023';
  end if;
  perform public.publish_my_candidate_public_summary($1,$2,$3,'2026-12-07-public-v1');
  update public.candidate_public_summaries s set
    previous_role_codes = array(select distinct unnest($4)),
    skill_codes = array(select distinct unnest($5)),
    employer_codes = array(select distinct unnest($6)),
    education_code = nullif($7, ''), cv_consent_version = $8
  where s.user_id = auth.uid();
end;
$$;

create function public.search_anonymous_candidate_cvs(
  keyword_groups jsonb, match_mode text, region_code text default null,
  experience_band text default null, skill_code text default null,
  employer_code text default null, education_code text default null
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
begin
  if jsonb_typeof($1) is distinct from 'array' or $2 is null or $2 not in ('all','any') then return '[]'; end if;
  if jsonb_array_length($1) > 12 or octet_length($1::text) > 40000 then return '[]'; end if;
  if exists (select 1 from jsonb_array_elements($1) g where jsonb_typeof(g) <> 'array') then return '[]'; end if;
  if jsonb_array_length($1) = 0 and coalesce($3,$4,$5,$6,$7) is null then return '[]'; end if;

  with eligible as (
    select s.role_code, s.region_code, s.experience_band,
      case when s.cv_consent_version = '2026-12-08-public-cv-v1' then s.skill_codes else '{}' end as skills,
      case when s.cv_consent_version = '2026-12-08-public-cv-v1' then s.education_code end as education,
      to_jsonb(array['role:' || s.role_code] ||
        case when s.cv_consent_version = '2026-12-08-public-cv-v1' then
          array(select 'role:' || unnest(s.previous_role_codes)) ||
          array(select 'skill:' || unnest(s.skill_codes)) ||
          case when s.education_code is null then '{}' else array['education:' || s.education_code] end
        else '{}' end) as terms
    from public.candidate_public_summaries s
    join public.verified_candidate_registrations a on a.id = s.user_id
    where s.consent_version = '2026-12-07-public-v1'
      and ($3 is null or s.region_code = $3)
      and ($4 is null or s.experience_band = $4)
      and ($5 is null or (s.cv_consent_version = '2026-12-08-public-cv-v1' and $5 = any(s.skill_codes)))
      and ($6 is null or (s.cv_consent_version = '2026-12-08-public-cv-v1' and $6 = any(s.employer_codes)))
      and ($7 is null or (s.cv_consent_version = '2026-12-08-public-cv-v1' and s.education_code = $7))
  ), matches as (
    select e.* from eligible e
    where jsonb_array_length($1) = 0
      or ($2 = 'all' and not exists (
        select 1 from jsonb_array_elements($1) g where not (e.terms ?| array(select jsonb_array_elements_text(g)))
      ))
      or ($2 = 'any' and exists (
        select 1 from jsonb_array_elements($1) g where e.terms ?| array(select jsonb_array_elements_text(g))
      ))
  ), public_rows as (
    select m.role_code, m.region_code, m.experience_band, m.skills, m.education from matches m where $6 is null
    union all
    select m.role_code, m.region_code, m.experience_band, array[]::text[], null::text
    from matches m where $6 is not null
    group by m.role_code, m.region_code, m.experience_band having count(*) >= 3
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'role_code', r.role_code, 'region_code', r.region_code, 'experience_band', r.experience_band,
    'skill_codes', r.skills, 'education_code', r.education
  )), '[]') into result
  from (select * from public_rows order by 1, 2, 3, 4, 5 limit 12) r;
  return result;
end;
$$;

revoke all on function public.public_cv_allowed_codes(text), public.my_candidate_public_cv_summary(),
  public.publish_my_candidate_cv_summary(text,text,text,text[],text[],text[],text,text),
  public.search_anonymous_candidate_cvs(jsonb,text,text,text,text,text,text)
  from public, anon, authenticated;
grant execute on function public.my_candidate_public_cv_summary(),
  public.publish_my_candidate_cv_summary(text,text,text,text[],text[],text[],text,text) to authenticated;
grant execute on function public.search_anonymous_candidate_cvs(jsonb,text,text,text,text,text,text) to anon, authenticated;

commit;
