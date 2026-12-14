begin;

alter table public.candidates add column archived_at timestamptz;
create index candidates_archive_listing on public.candidates(organization_id, archived_at desc, id)
  where archived_at is not null and merged_into is null;

create policy candidate_active_read on public.candidates as restrictive
  for select to authenticated using (archived_at is null);

-- Keep the existing permission rules and add the active-card predicate to
-- privileged readers that bypass the candidate table's RLS.
do $migration$
declare
  fn regprocedure;
  definition text;
begin
  foreach fn in array array[
    'public.can_read_candidate(uuid)'::regprocedure,
    'public.search_good_job_workspace_pool(uuid,jsonb,integer)'::regprocedure,
    'public.organization_anonymous_role_matches(text[])'::regprocedure,
    'public.organization_anonymous_role_page(text[],integer)'::regprocedure
  ] loop
    definition := pg_get_functiondef(fn);
    if strpos(definition,'c.merged_into is null')=0 then
      raise exception 'Missing active-card predicate in %', fn;
    end if;
    execute replace(definition,'c.merged_into is null','c.merged_into is null and c.archived_at is null');
  end loop;
end
$migration$;

create function public.set_organization_candidate_archived(org uuid, candidate_ids uuid[], archive boolean)
returns integer language plpgsql security definer set search_path='' as $body$
declare
  ids uuid[];
  changed_count integer;
begin
  if not public.org_capability(org,'organization.manage') then
    raise exception 'ORGANIZATION_ADMIN_REQUIRED' using errcode='42501';
  end if;
  if archive is null or coalesce(cardinality(candidate_ids),0) not between 1 and 50
    or array_position(candidate_ids,null) is not null then
    raise exception 'INVALID_ARCHIVE_SELECTION' using errcode='22023';
  end if;
  select array_agg(distinct input.id) into ids from unnest(candidate_ids) input(id);

  -- Lock candidates in a stable order and reject the whole selection when an
  -- ID is missing, from a different organization, or already merged.
  perform c.id from public.candidates c
    where c.id=any(ids) and c.organization_id=org and c.merged_into is null
    order by c.id for update;
  get diagnostics changed_count = row_count;
  if changed_count<>cardinality(ids) then
    raise exception 'INVALID_ARCHIVE_SELECTION' using errcode='22023';
  end if;

  with changed as (
    update public.candidates c set archived_at=case when archive then statement_timestamp() end
      where c.organization_id=org and c.id=any(ids) and c.merged_into is null
        and (c.archived_at is null)=archive
      returning c.id
  )
  insert into public.management_audit(organization_id,actor_id,entity_type,entity_id,action)
    select org,auth.uid(),'candidates',changed.id,
      case when archive then 'candidate_archived' else 'candidate_restored' end from changed;
  get diagnostics changed_count = row_count;
  return changed_count;
end
$body$;

create function public.organization_candidate_archive(org uuid, page_number integer default 0)
returns table(id uuid, full_name text, archived_at timestamptz)
language plpgsql stable security definer set search_path='' as $body$
begin
  if not public.org_capability(org,'organization.manage') then
    raise exception 'ORGANIZATION_ADMIN_REQUIRED' using errcode='42501';
  end if;
  if page_number is null or page_number<0 then
    raise exception 'INVALID_PAGE' using errcode='22023';
  end if;
  return query select c.id,c.full_name,c.archived_at
    from public.candidates c where c.organization_id=org
      and c.archived_at is not null and c.merged_into is null
    order by c.archived_at desc,c.id limit 51 offset page_number::bigint*50;
end
$body$;

revoke all on function public.set_organization_candidate_archived(uuid,uuid[],boolean),
 public.organization_candidate_archive(uuid,integer) from public,anon,authenticated;
grant execute on function public.set_organization_candidate_archived(uuid,uuid[],boolean),
 public.organization_candidate_archive(uuid,integer) to authenticated;

notify pgrst,'reload schema';
commit;
