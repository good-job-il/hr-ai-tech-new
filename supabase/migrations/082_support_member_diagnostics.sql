begin;

-- Share the production capability calculation. Only definer functions can call
-- the member-specific helper. The support operator's authentication never changes.
create function public.member_org_capability(org uuid, member uuid, cap text)
returns boolean language plpgsql stable set search_path='' as $$
declare r text; k text;
begin
  select public.normalized_role(org,m.role),o.kind into r,k
  from public.memberships m join public.organizations o on o.id=m.organization_id
  where m.organization_id=org and m.user_id=member and m.status='active';
  if r is null then return false; end if;
  if r='org_admin' then
    return cap=any(array['organization.manage','team.manage','team.configure','jobs.manage','candidates.all','candidates.team','candidates.write','candidates.merge','candidates.export','cv.download','approvals.manage','tasks.manage','reports.read','rewards.read','rewards.manage']);
  end if;
  if cap in ('cv.download','candidates.export','rewards.manage') then
    return exists(select 1 from public.member_permissions p where p.organization_id=org and p.user_id=member and p.capability=cap);
  end if;
  if cap='rewards.read' then
    return (k='agency' and r='recruitment_manager') or r='finance' or exists
      (select 1 from public.member_permissions p where p.organization_id=org and p.user_id=member and p.capability='rewards.manage');
  end if;
  if r in ('recruitment_manager','hr_manager') then
    return cap=any(array['team.manage','team.configure','jobs.manage','candidates.all','candidates.team','candidates.write','approvals.manage','tasks.manage','reports.read']) or (cap='candidates.merge' and r='recruitment_manager');
  end if;
  if r='team_lead' then
    return cap=any(array['team.configure','candidates.team','candidates.write','approvals.manage','tasks.manage','reports.read']);
  end if;
  return r in ('recruitment_coordinator','internal_coordinator') and cap=any(array['candidates.write','tasks.manage']);
end
$$;
revoke all on function public.member_org_capability(uuid,uuid,text) from public,anon,authenticated,service_role;

create function public.member_org_capabilities(org uuid, member uuid)
returns text[] language sql stable set search_path='' as $$
  select coalesce(array_agg(c), '{}'::text[])
  from unnest(array['organization.manage','team.manage','team.configure','jobs.manage','candidates.all','candidates.team','candidates.write','candidates.merge','candidates.export','cv.download','approvals.manage','tasks.manage','reports.read','rewards.read','rewards.manage']) c
  where public.member_org_capability(org,member,c)
$$;
revoke all on function public.member_org_capabilities(uuid,uuid) from public,anon,authenticated,service_role;

create or replace function public.org_capability(org uuid, cap text)
returns boolean language sql stable security definer set search_path='' as $$
  select public.member_org_capability(org,auth.uid(),cap)
$$;

create or replace function public.my_capabilities(org uuid)
returns text[] language sql stable security definer set search_path='' as $$
  select public.member_org_capabilities(org,auth.uid())
$$;

create function public.platform_support_member_diagnostics(sid uuid, member uuid, reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare session_row public.platform_support_sessions; membership public.memberships;
begin
  if not public.is_platform_admin() or coalesce(length(trim(reason)),0) not between 1 and 500 then
    raise exception 'Diagnostics not permitted';
  end if;
  select * into session_row from public.platform_support_sessions s
  where s.id=sid and s.actor_id=auth.uid() and s.mode='read' and s.closed_at is null
  for share;
  if not found or session_row.expires_at<=clock_timestamp() then raise exception 'Diagnostics not permitted'; end if;

  select * into membership from public.memberships m
  where m.organization_id=session_row.organization_id and m.user_id=member;
  if not found then raise exception 'Diagnostics not permitted'; end if;

  insert into public.management_audit(organization_id, actor_id, entity_type, entity_id, action, details)
  values(session_row.organization_id,auth.uid(),'platform_support_sessions',sid,'support_member_permissions_viewed',
    jsonb_build_object('member_id',member,'reason',trim(reason)));

  return jsonb_build_object('role',membership.role,'status',membership.status,
    'capabilities', public.member_org_capabilities(session_row.organization_id,member));
end
$$;
revoke all on function public.platform_support_member_diagnostics(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.platform_support_member_diagnostics(uuid,uuid,text) to authenticated;
commit;
