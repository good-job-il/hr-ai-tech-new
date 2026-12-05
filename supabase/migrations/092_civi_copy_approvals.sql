begin;

create table public.civi_copy_approvals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  manifest_sha256 text not null check (manifest_sha256 ~ '^[0-9a-f]{64}$'),
  counts jsonb not null,
  approved_by uuid not null references auth.users,
  approved_at timestamptz not null default now(),
  unique (organization_id, manifest_sha256)
);
alter table public.civi_copy_approvals enable row level security;
revoke all on public.civi_copy_approvals from public, anon, authenticated;

-- A receipt records the organization's decision. It neither accepts export
-- files nor runs a copy, and must not be used as proof of source completeness.
create function public.approve_civi_copy(org uuid, manifest_hash text, section_counts jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  approval uuid;
  required_counts constant text[] := array['candidates','staff','clients','jobs','referrals','events','workHistory','documents'];
begin
  if not public.is_member(org) or not public.org_capability(org,'candidates.write') then
    raise exception 'Not permitted' using errcode='42501';
  end if;
  if manifest_hash is null or manifest_hash !~ '^[0-9a-f]{64}$'
    or jsonb_typeof(section_counts) is distinct from 'object' then
    raise exception 'INVALID_APPROVAL';
  end if;
  if not (section_counts ?& required_counts)
    or exists (
      select 1 from jsonb_each(section_counts) as section(key,value)
      where not (section.key=any(required_counts)) or jsonb_typeof(section.value)<>'number'
         or section.value::text !~ '^(0|[1-9][0-9]{0,8})$'
    ) then
    raise exception 'INVALID_APPROVAL';
  end if;
  insert into public.civi_copy_approvals(organization_id,manifest_sha256,counts,approved_by)
  values(org,manifest_hash,section_counts,auth.uid())
  on conflict (organization_id,manifest_sha256) do nothing
  returning id into approval;
  if approval is null then
    select id into strict approval from public.civi_copy_approvals
      where organization_id=org and manifest_sha256=manifest_hash and counts=section_counts;
  else
    insert into public.management_audit(organization_id,actor_id,entity_type,entity_id,action)
    values(org,auth.uid(),'civi_copy_approvals',approval,'copy_approved');
  end if;
  return approval;
end;
$$;
revoke all on function public.approve_civi_copy(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.approve_civi_copy(uuid,text,jsonb) to authenticated;

commit;
