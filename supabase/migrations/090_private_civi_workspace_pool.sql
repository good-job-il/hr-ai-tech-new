begin;

-- Use verified import IDs, which cannot be substituted by a label or a filter.
create function public.good_job_civi_candidate_ids(org uuid)
returns setof uuid language sql stable set search_path='' as $$
  select r.candidate_id from public.candidate_import_rows r
  join public.candidate_import_jobs j on j.id=r.job_id
  where org='9ebb58cd-1ebb-41bd-9b6f-07883551cac9'::uuid
    and j.id='6b1139e8-7c12-48df-8001-6fa5a844f44a' and j.organization_id=org
    and j.state='completed' and r.status='created' and r.candidate_id is not null
$$;
revoke all on function public.good_job_civi_candidate_ids(uuid) from public,anon,authenticated;

-- Consent can apply to the candidate's ordinary profile. It never publishes
-- the historical card held by the organization that imported it.
do $$
declare
  definition text := pg_get_functiondef('public.consented_candidate_ids(uuid)'::regprocedure);
  anchor text := 'and public.can_read_candidate(candidate.id)';
begin
  if length(definition)-length(replace(definition,anchor,''))<>length(anchor) then
    raise exception 'Unexpected candidate consent definition';
  end if;
  execute replace(definition,anchor,anchor || $scope$
    and not exists (
      select 1 from public.good_job_civi_candidate_ids('9ebb58cd-1ebb-41bd-9b6f-07883551cac9') private_id
      where candidate.organization_id='9ebb58cd-1ebb-41bd-9b6f-07883551cac9' and private_id=candidate.id
    )$scope$);
end;
$$;

-- Keep the existing consent-controlled search as a separate entry point.
do $$
declare
  definition text := pg_get_functiondef('public.search_candidate_pool(uuid,jsonb,integer)'::regprocedure);
  guard_text text := 'if not public.is_member(org) or page is null or page<0 then';
  consent_text text := 'and ((select public.is_platform_admin()) or c.id in (select public.consented_candidate_ids($1)))';
begin
  if length(definition)-length(replace(definition,guard_text,''))<>length(guard_text)
    or length(definition)-length(replace(definition,consent_text,''))<>length(consent_text) then
    raise exception 'Unexpected candidate search definition';
  end if;

  definition := replace(definition,'FUNCTION public.search_candidate_pool(','FUNCTION public.search_good_job_workspace_pool(');
  definition := replace(definition,'LANGUAGE plpgsql','LANGUAGE plpgsql SECURITY DEFINER');
  definition := replace(definition,guard_text,$guard$
    if org is distinct from '9ebb58cd-1ebb-41bd-9b6f-07883551cac9'::uuid
      or not public.is_member(org) or not public.org_capability(org,'candidates.write')
      or page is null or page<0 then$guard$);
  definition := replace(definition,consent_text,$scope$
    and (
      c.owner_id=(select auth.uid()) or c.visibility='shared'
      or (select public.org_capability($1,'candidates.all'))
      or ((select public.org_capability($1,'candidates.team')) and public.manages_member($1,c.owner_id))
      or exists(select 1 from public.candidate_access a where a.candidate_id=c.id and a.user_id=(select auth.uid()))
    )
    and (
      c.id in (select public.consented_candidate_ids($1))
      or c.id in (select public.good_job_civi_candidate_ids($1))
    )$scope$);
  execute definition;
end;
$$;

-- This dispatcher runs with the caller's rights so the fallback retains RLS.
create function public.search_workspace_candidate_pool(org uuid, filters jsonb default '{}', page integer default 0)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
  if org='9ebb58cd-1ebb-41bd-9b6f-07883551cac9'::uuid
    and public.is_member(org) and public.org_capability(org,'candidates.write') then
    return public.search_good_job_workspace_pool(org,filters,page);
  end if;
  return public.search_candidate_pool(org,filters,page);
end;
$$;

revoke all on function public.search_good_job_workspace_pool(uuid,jsonb,integer),
  public.search_workspace_candidate_pool(uuid,jsonb,integer) from public,anon,authenticated;
grant execute on function public.search_good_job_workspace_pool(uuid,jsonb,integer),
  public.search_workspace_candidate_pool(uuid,jsonb,integer) to authenticated;

commit;
