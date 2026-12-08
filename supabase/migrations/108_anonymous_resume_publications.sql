begin;

-- This record is authored and approved independently of a private CV or an organizational candidate.
create table public.anonymous_resume_publications (
  user_id uuid primary key references auth.users on delete cascade,
  revision uuid not null unique default gen_random_uuid(),
  status text not null check (status in ('pending','published','changes_requested','withdrawn')),
  metadata jsonb not null,
  document jsonb not null,
  consent_version text not null check (consent_version = '2026-12-full-anonymous-v1'),
  consented_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users on delete set null
);
alter table public.anonymous_resume_publications enable row level security;
revoke all on public.anonymous_resume_publications from public, anon, authenticated;
create index anonymous_resume_review_queue on public.anonymous_resume_publications (consented_at)
  where status = 'pending';

create function public.submit_anonymous_resume(metadata jsonb, document jsonb, consent_version text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  body_key text;
  field_value text;
  field_limit integer;
  allowed_kind text;
  code_list jsonb;
  reviewer_copy jsonb := '{}'::jsonb;
begin
  if actor is null or not exists (select 1 from public.verified_candidate_registrations where id = actor) then
    raise exception 'VERIFIED_CANDIDATE_REQUIRED' using errcode = '42501';
  end if;
  if $3 is distinct from '2026-12-full-anonymous-v1' then
    raise exception 'ANONYMOUS_RESUME_CONSENT_REQUIRED' using errcode = '22023';
  end if;
  if jsonb_typeof($1) is distinct from 'object' or jsonb_typeof($2) is distinct from 'object'
     or octet_length($1::text) > 8000 or octet_length($2::text) > 48000
     or exists (select 1 from jsonb_object_keys($1) k
       where k not in ('role_code','region_code','experience_band','skill_codes','employer_codes','education_code','previous_role_codes'))
     or exists (select 1 from jsonb_object_keys($2) k
       where k not in ('profile','experience','education','skills','languages')) then
    raise exception 'INVALID_ANONYMOUS_RESUME' using errcode = '22023';
  end if;

  if not coalesce($1->>'role_code' = any(public.public_cv_allowed_codes('role')), false)
    or not coalesce($1->>'region_code' in ('tel-aviv','center','sharon','shfela','jerusalem','haifa','north','south','judea'), false)
    or not coalesce($1->>'experience_band' in ('undisclosed','entry','one-to-three','four-to-six','seven-plus'), false)
    or (nullif($1->>'education_code', '') is not null and
      $1->>'education_code' <> all(public.public_cv_allowed_codes('education'))) then
    raise exception 'INVALID_ANONYMOUS_RESUME' using errcode = '22023';
  end if;
  for body_key, allowed_kind, field_limit in
    select * from (values ('skill_codes','skill',8),('employer_codes','employer',3),('previous_role_codes','role',3)) v
  loop
    code_list := $1->body_key;
    if jsonb_typeof(code_list) is distinct from 'array' then
      raise exception 'INVALID_ANONYMOUS_RESUME' using errcode = '22023';
    end if;
    if jsonb_array_length(code_list) > field_limit or exists (
        select 1 from jsonb_array_elements_text(code_list) v
        where v is null or v <> all(public.public_cv_allowed_codes(allowed_kind))
    ) then
      raise exception 'INVALID_ANONYMOUS_RESUME' using errcode = '22023';
    end if;
  end loop;

  for body_key, field_limit in
    select * from (values ('profile',1000),('experience',8000),('education',2500),('skills',1500),('languages',600)) v
  loop
    if $2 ? body_key and jsonb_typeof($2->body_key) <> 'string' then
      raise exception 'INVALID_ANONYMOUS_RESUME' using errcode = '22023';
    end if;
    field_value := btrim(coalesce($2->>body_key, ''), E' \r\n\t');
    if char_length(field_value) > field_limit then
      raise exception 'INVALID_ANONYMOUS_RESUME' using errcode = '22023';
    end if;
    -- Reject contact markers before a reviewer ever sees the submission. The reviewer checks narrative identifiers.
    if field_value ~* '(@|https?://|www[.]|mailto:|linkedin|facebook|instagram|t[.]me/|wa[.]me/|[[:alnum:]-]+[.](com|co[.]il|org|net|io|me)([^[:alnum:]]|$)|[0-9]([().+ /-]*[0-9]){6,})'
       or field_value ~ U&'[\200B-\200F\202A-\202E\2066-\2069\FEFF]' then
      raise exception 'ANONYMOUS_RESUME_IDENTIFIERS' using errcode = '22023';
    end if;
    reviewer_copy := reviewer_copy || jsonb_build_object(body_key, field_value);
  end loop;
  if reviewer_copy->>'experience' = '' and reviewer_copy->>'education' = '' then
    raise exception 'ANONYMOUS_RESUME_NEEDS_CONTENT' using errcode = '22023';
  end if;

  insert into public.anonymous_resume_publications as p (user_id,status,metadata,document,consent_version)
  values(actor,'pending',$1,reviewer_copy,$3)
  on conflict (user_id) do update set
    revision=gen_random_uuid(), status='pending', metadata=excluded.metadata, document=excluded.document,
    consent_version=excluded.consent_version, consented_at=now(), reviewed_at=null, reviewed_by=null;
end;
$$;

create function public.my_anonymous_resume()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('status', p.status, 'metadata', p.metadata, 'document', p.document)
    from public.anonymous_resume_publications p where p.user_id = auth.uid();
$$;

create function public.withdraw_anonymous_resume()
returns void language sql security definer set search_path = '' as $$
  update public.anonymous_resume_publications set status = 'withdrawn', revision = gen_random_uuid()
    where user_id = auth.uid() and status <> 'withdrawn';
$$;

create function public.anonymous_resume_review_queue()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not public.is_platform_admin() then raise exception 'Not permitted' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(r.info), '[]') into result from (
    select jsonb_build_object('revision', p.revision, 'metadata', p.metadata - 'employer_codes', 'document', p.document) as info
    from public.anonymous_resume_publications p
    join public.verified_candidate_registrations a on a.id = p.user_id
    where p.status = 'pending' order by p.consented_at, p.revision limit 20
  ) r;
  return result;
end;
$$;

create function public.review_anonymous_resume(revision uuid, approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'Not permitted' using errcode = '42501'; end if;
  update public.anonymous_resume_publications p set
    status = case when $2 then 'published' else 'changes_requested' end,
    reviewed_at = now(), reviewed_by = auth.uid()
  where p.revision = $1 and p.status = 'pending' and $2 is not null
    and exists (select 1 from public.verified_candidate_registrations a where a.id = p.user_id);
  if not found then raise exception 'REVIEW_CHANGED' using errcode = '22023'; end if;
end;
$$;

create function public.read_public_anonymous_resume(public_key uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('document', p.document, 'metadata', jsonb_build_object(
    'role_code',p.metadata->'role_code', 'region_code',p.metadata->'region_code',
    'experience_band',p.metadata->'experience_band', 'skill_codes',p.metadata->'skill_codes',
    'education_code',p.metadata->'education_code'
  )) from public.anonymous_resume_publications p
    join public.verified_candidate_registrations a on a.id = p.user_id
    where p.revision = $1 and p.status = 'published';
$$;

create function public.find_public_anonymous_resumes(
  keyword_groups jsonb, match_mode text, region_code text default null,
  experience_band text default null, skill_code text default null,
  employer_code text default null, education_code text default null
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if jsonb_typeof($1) is distinct from 'array' or not coalesce($2 in ('all','any'),false) then return '[]'; end if;
  if jsonb_array_length($1) > 12 or octet_length($1::text) > 40000 then return '[]'; end if;
  if exists (select 1 from jsonb_array_elements($1) g
      where jsonb_typeof(g) <> 'object' or jsonb_typeof(g->'codes') is distinct from 'array'
         or not coalesce(g->>'word' ~ '^[[:alnum:]]{1,120}$', false)) then return '[]'; end if;
  if jsonb_array_length($1) = 0 and coalesce($3,$4,$5,$6,$7) is null then return '[]'; end if;

  with eligible as (
    select p.revision, p.metadata->>'role_code' as role_code, p.metadata->>'region_code' as region_code,
      p.metadata->>'experience_band' as experience_band, p.metadata->'skill_codes' as skill_codes,
      nullif(p.metadata->>'education_code','') as education_code,
      to_jsonb(array['role:' || (p.metadata->>'role_code')] ||
        array(select 'role:' || jsonb_array_elements_text(p.metadata->'previous_role_codes')) ||
        array(select 'skill:' || jsonb_array_elements_text(p.metadata->'skill_codes')) ||
        array['education:' || coalesce(p.metadata->>'education_code','')]) as terms,
      lower(concat_ws(' ', p.document->>'profile', p.document->>'experience',
        p.document->>'education', p.document->>'skills', p.document->>'languages')) as searchable
    from public.anonymous_resume_publications p
    join public.verified_candidate_registrations a on a.id = p.user_id
    where p.status = 'published' and ($3 is null or p.metadata->>'region_code' = $3)
      and ($4 is null or p.metadata->>'experience_band' = $4)
      and ($5 is null or (p.metadata->'skill_codes') ? $5)
      and ($6 is null or (p.metadata->'employer_codes') ? $6)
      and ($7 is null or p.metadata->>'education_code' = $7)
  ), matches as (
    select e.* from eligible e
    cross join lateral (
      select count(*) filter (where
        e.terms ?| array(select jsonb_array_elements_text(g->'codes'))
        or (length(g->>'word') >= 2 and strpos(e.searchable,g->>'word') > 0)
      ) as hit from jsonb_array_elements($1) g
    ) h
    where jsonb_array_length($1) = 0 or ($2 = 'all' and h.hit = jsonb_array_length($1))
      or ($2 = 'any' and h.hit > 0)
  ), public_rows as (
    select m.role_code,m.region_code,m.experience_band,m.skill_codes,m.education_code,m.revision as document_key
      from matches m where $6 is null
    union all
    select m.role_code,m.region_code,m.experience_band,'[]'::jsonb,null::text,null::uuid
      from matches m where $6 is not null
      group by m.role_code,m.region_code,m.experience_band having count(*) >= 3
  )
  select coalesce(jsonb_agg(to_jsonb(r)), '[]') into result from
    (select * from public_rows order by role_code,region_code,experience_band,document_key limit 12) r;
  return result;
end;
$$;

revoke all on function public.submit_anonymous_resume(jsonb,jsonb,text), public.my_anonymous_resume(),
  public.withdraw_anonymous_resume(), public.anonymous_resume_review_queue(),
  public.review_anonymous_resume(uuid,boolean),public.read_public_anonymous_resume(uuid),
  public.find_public_anonymous_resumes(jsonb,text,text,text,text,text,text)
  from public, anon, authenticated;
grant execute on function public.submit_anonymous_resume(jsonb,jsonb,text),public.my_anonymous_resume(),
  public.withdraw_anonymous_resume(),public.anonymous_resume_review_queue(),
  public.review_anonymous_resume(uuid,boolean) to authenticated;
grant execute on function public.read_public_anonymous_resume(uuid),
  public.find_public_anonymous_resumes(jsonb,text,text,text,text,text,text) to anon, authenticated;

commit;
