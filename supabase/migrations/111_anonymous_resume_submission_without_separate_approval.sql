begin;

alter table public.anonymous_resume_publications add column submitted_at timestamptz;
update public.anonymous_resume_publications set submitted_at=consented_at;
alter table public.anonymous_resume_publications
  alter column submitted_at set not null,
  alter column submitted_at set default now(),
  alter column consent_version drop not null,
  alter column consented_at drop not null,
  alter column consented_at drop default;

drop index public.anonymous_resume_review_queue;
create index anonymous_resume_review_queue on public.anonymous_resume_publications (submitted_at, revision)
  where status='pending';

-- Keep the previous client contract for submissions made with the old form.
create or replace function public.submit_anonymous_resume(metadata jsonb, document jsonb, consent_version text)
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
  if $3 is not null and $3 <> '2026-12-full-anonymous-v1' then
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

  insert into public.anonymous_resume_publications as p (user_id,status,metadata,document,consent_version,consented_at,submitted_at)
  values(actor,'pending',$1,reviewer_copy,$3,case when $3 is not null then now() end,now())
  on conflict (user_id) do update set
    revision=gen_random_uuid(), status='pending', metadata=excluded.metadata, document=excluded.document,
    consent_version=excluded.consent_version, consented_at=excluded.consented_at,
    submitted_at=excluded.submitted_at, reviewed_at=null, reviewed_by=null;
end;
$$;

create function public.submit_anonymous_resume(metadata jsonb, document jsonb)
returns void language sql security invoker set search_path='' as $$
  select public.submit_anonymous_resume($1,$2,null::text);
$$;

revoke all on function public.submit_anonymous_resume(jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.submit_anonymous_resume(jsonb,jsonb) to authenticated;

create or replace function public.anonymous_resume_review_queue()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not public.is_platform_admin() then raise exception 'Not permitted' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(r.info), '[]') into result from (
    select jsonb_build_object('revision', p.revision, 'metadata', p.metadata - 'employer_codes', 'document', p.document) as info
    from public.anonymous_resume_publications p
    join public.verified_candidate_registrations a on a.id = p.user_id
    where p.status = 'pending' order by p.submitted_at, p.revision limit 20
  ) r;
  return result;
end;
$$;

commit;
