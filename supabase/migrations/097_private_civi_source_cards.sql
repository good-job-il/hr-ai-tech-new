begin;

-- The original batch stays eligible. Trusted Civi history imports also establish
-- a private source link, without rewriting the original batch's audit records.
create or replace function public.good_job_civi_candidate_ids(org uuid)
returns setof uuid language sql stable set search_path='' as $$
  select r.candidate_id from public.candidate_import_rows r
  join public.candidate_import_jobs j on j.id=r.job_id
  where org='9ebb58cd-1ebb-41bd-9b6f-07883551cac9'::uuid
    and j.id='6b1139e8-7c12-48df-8001-6fa5a844f44a' and j.organization_id=org
    and j.state='completed' and r.status='created' and r.candidate_id is not null
  union
  select link.candidate_id from public.candidate_source_links link
  join public.candidates candidate on candidate.id=link.candidate_id
    and candidate.organization_id=link.organization_id
  where org='9ebb58cd-1ebb-41bd-9b6f-07883551cac9'::uuid
    and link.organization_id=org and link.source_system='civi'
    and candidate.merged_into is null
$$;
revoke all on function public.good_job_civi_candidate_ids(uuid) from public,anon,authenticated;

commit;
