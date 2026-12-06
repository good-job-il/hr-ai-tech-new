begin;

create table public.civi_candidate_import_receipts (
  organization_id uuid not null references public.organizations,
  source_candidate text not null,
  fingerprint text not null check(fingerprint ~ '^[a-f0-9]{64}$'),
  candidate_id uuid not null references public.candidates,
  imported_by uuid not null references auth.users,
  imported_at timestamptz not null default now(),
  primary key(organization_id,source_candidate)
);
alter table public.civi_candidate_import_receipts enable row level security;
revoke all on public.civi_candidate_import_receipts from public,anon,authenticated;

create function public.plan_civi_candidate_import(
  org uuid, actor uuid, source_id text, fingerprint text, full_name text, email_address text,
  phone_number text, new_candidate uuid
) returns jsonb language plpgsql security definer set search_path='' as $$
declare receipt public.civi_candidate_import_receipts; matches uuid[]; matched public.candidates;
  normalized_email text := lower(trim(email_address)); normalized_phone text := public.normalize_candidate_phone(phone_number);
begin
  perform set_config('request.jwt.claim.sub',actor::text,true);
  if org is distinct from '9ebb58cd-1ebb-41bd-9b6f-07883551cac9'::uuid
     or actor is null or not public.is_member(org) or not public.org_capability(org,'candidates.write') then
    raise exception 'CIVI_NOT_PERMITTED' using errcode='42501';
  end if;
  if source_id is null or source_id !~ '^[0-9]{1,20}$' or fingerprint is null
     or fingerprint !~ '^[a-f0-9]{64}$' or new_candidate is null
     or coalesce(length(trim(full_name)),0) not between 1 and 160
     or (coalesce(normalized_email,'')='' and normalized_phone is null) then raise exception 'CIVI_INVALID_PACKAGE'; end if;

  select r.* into receipt from public.civi_candidate_import_receipts r
    where r.organization_id=org and r.source_candidate=source_id;
  if found then
    if not public.can_read_candidate(receipt.candidate_id) then raise exception 'CIVI_NOT_PERMITTED' using errcode='42501'; end if;
    if receipt.fingerprint<>plan_civi_candidate_import.fingerprint then raise exception 'CIVI_CHANGED_SNAPSHOT'; end if;
    return jsonb_build_object('candidate',receipt.candidate_id,'replayed',true,'existing',true);
  end if;
  if exists(select 1 from public.candidate_source_links l where l.organization_id=org
    and l.source_system='civi' and l.source_candidate_id=source_id) then raise exception 'CIVI_PREVIOUS_IMPORT'; end if;

  select array_agg(c.id) into matches from public.candidates c where c.organization_id=org and c.merged_into is null
    and ((normalized_email<>'' and c.email_key=normalized_email) or (normalized_phone is not null and c.phone_key=normalized_phone));
  if coalesce(cardinality(matches),0)>1 then raise exception 'CIVI_CONTACT_CONFLICT'; end if;
  if cardinality(matches)=1 then
    select c.* into strict matched from public.candidates c where c.id=matches[1];
    if not public.can_read_candidate(matched.id) or lower(trim(matched.full_name))<>lower(trim(full_name))
       or (normalized_email<>'' and coalesce(matched.email_key,'')<>'' and matched.email_key<>normalized_email)
       or (normalized_phone is not null and matched.phone_key is not null and matched.phone_key<>normalized_phone)
       or exists(select 1 from public.candidate_source_links l where l.organization_id=org and l.candidate_id=matched.id) then
      raise exception 'CIVI_CONTACT_CONFLICT';
    end if;
    return jsonb_build_object('candidate',matched.id,'replayed',false,'existing',true);
  end if;
  return jsonb_build_object('candidate',new_candidate,'replayed',false,'existing',false);
end$$;

create function public.finish_civi_candidate_import(
  org uuid, actor uuid, source_id text, fingerprint text, full_name text,
  email_address text, phone_number text, city_name text, new_candidate uuid,
  expected_candidate uuid, history_rows jsonb, document_rows jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare plan jsonb; candidate uuid; event_result jsonb; document jsonb;
  added integer := 0; affected integer; path text; label text;
begin
  perform pg_advisory_xact_lock(hashtextextended('civi-single:'||org::text,0));
  plan := public.plan_civi_candidate_import(org,actor,source_id,fingerprint,full_name,email_address,phone_number,new_candidate);
  candidate := (plan->>'candidate')::uuid;
  if candidate is distinct from expected_candidate then raise exception 'CIVI_CONTACT_CONFLICT'; end if;
  if (plan->>'replayed')::boolean then
    return jsonb_build_object('candidate',candidate,'replayed',true,'events',0,'documents',0);
  end if;
  if jsonb_typeof(document_rows) is distinct from 'array' or jsonb_array_length(document_rows) not between 2 and 16 then
    raise exception 'CIVI_INVALID_PACKAGE';
  end if;
  if not (plan->>'existing')::boolean then
    insert into public.candidates(id,organization_id,owner_id,created_by,full_name,email,phone,city,visibility)
      values(candidate,org,actor,actor,trim(full_name),lower(trim(email_address)),trim(phone_number),city_name,'shared');
  end if;
  event_result := public.import_candidate_source_events(candidate,source_id,history_rows);
  for document in select value from jsonb_array_elements(document_rows) loop
    path := document->>'path';
    label := document->>'label';
    if path is null or path !~ ('^'||org::text||'/'||candidate::text||'/civi-[0-9a-f]{64}\.(pdf|docx|txt)$')
      or label is null or length(trim(label)) not between 1 and 240
      or not exists(select 1 from storage.objects o where o.bucket_id='organization-cvs' and o.name=path) then
      raise exception 'CIVI_DOCUMENT_NOT_STORED';
    end if;
    insert into public.candidate_documents(organization_id,candidate_id,object_path,label,uploaded_by)
      values(org,candidate,path,label,actor) on conflict(object_path) do nothing;
    get diagnostics affected = row_count;
    added := added+affected;
  end loop;
  insert into public.civi_candidate_import_receipts(organization_id,source_candidate,fingerprint,candidate_id,imported_by)
    values(org,source_id,fingerprint,candidate,actor);
  return jsonb_build_object('candidate',candidate,'replayed',false,'events',event_result->'inserted','documents',added);
end$$;

revoke all on function public.plan_civi_candidate_import(uuid,uuid,text,text,text,text,text,uuid),
  public.finish_civi_candidate_import(uuid,uuid,text,text,text,text,text,text,uuid,uuid,jsonb,jsonb)
  from public,anon,authenticated;
grant execute on function public.plan_civi_candidate_import(uuid,uuid,text,text,text,text,text,uuid),
  public.finish_civi_candidate_import(uuid,uuid,text,text,text,text,text,text,uuid,uuid,jsonb,jsonb)
  to service_role;

commit;
