begin;

create table public.team_work_handovers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  former_member uuid not null references auth.users,
  recipient uuid not null references auth.users,
  items jsonb not null,
  created_at timestamptz not null default now(),
  forwarded_to uuid references auth.users
);
alter table public.team_work_handovers enable row level security;
revoke all on public.team_work_handovers from public,anon,authenticated;

create index team_work_handover_history_idx on public.management_audit(entity_id,organization_id)
  where entity_type='candidates' and action='team_handover';

create function public.team_open_work(org uuid, source_user uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  with placements as (
    select p.id,c.id as candidate_id,c.owner_id,c.full_name,j.title
    from public.candidate_placements p
    join public.candidates c on c.id=p.candidate_id and c.organization_id=p.organization_id
    join public.jobs j on j.id=p.job_id
    left join public.recruitment_followups f on f.placement_id=p.id
    where p.organization_id=org and c.merged_into is null and c.archived_at is null
      and coalesce(f.coordinator,c.owner_id)=source_user
      and (p.status in ('submitted','reviewing','interview','offer') or exists (
        select 1 from public.placement_interviews i
        where i.placement_id=p.id and i.cancelled_at is null and i.starts_at>=statement_timestamp()
      ))
  ), applications as (
    select a.id,j.title
    from public.applications a join public.jobs j on j.id=a.job_id
    where j.organization_id=org and a.handler_id=source_user
      and (a.status in ('submitted','reviewing','interview','offer') or exists (
        select 1 from public.interviews i
        where i.application_id=a.id and i.cancelled_at is null and i.starts_at>=statement_timestamp()
      ))
  ), items as (
    select distinct 'candidate' as kind,p.candidate_id as id,p.full_name as label
    from placements p where p.owner_id=source_user
    union all select 'placement',p.id,p.full_name||' · '||p.title from placements p
    union all select 'application',a.id,a.title from applications a
    union all select 'task',t.id,t.title from public.recruitment_tasks t
      where t.organization_id=org and coalesce(t.assigned_to,t.created_by)=source_user and not t.done
    union all select 'referral',r.id,p.full_name||' · '||p.title
      from placements p join public.client_presentations r on r.placement_id=p.id and r.revoked_at is null
    union all select 'referral',s.id,p.full_name||' · '||p.title
      from placements p
      cross join lateral (
        select s.id,s.status from public.candidate_submissions s
        where s.placement_id=p.id order by s.created_at desc,s.id desc limit 1
      ) s
      where s.status in ('pending','approved','sent')
        and not exists(select 1 from public.client_presentations r where r.placement_id=p.id)
    union all select 'interview',i.id,p.title from placements p join public.placement_interviews i
      on i.placement_id=p.id where i.cancelled_at is null and i.starts_at>=statement_timestamp()
    union all select 'interview',i.id,a.title from applications a join public.interviews i
      on i.application_id=a.id where i.cancelled_at is null and i.starts_at>=statement_timestamp()
  )
  select coalesce(jsonb_agg(to_jsonb(items) order by kind,id),'[]'::jsonb) from items
$$;

create function public.preview_team_closure(org uuid, member uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  target public.memberships;
  manager record;
  administrator boolean := public.org_capability(org,'organization.manage');
begin
  select * into target from public.memberships m
    where m.organization_id=org and m.user_id=member;
  if not found or member=auth.uid() or target.status='closed' or
    not (administrator or (
      target.manager_id is not null and target.manager_id=auth.uid() and target.role='recruitment_coordinator'
      and public.org_capability(org,'team.configure')
      and exists(select 1 from public.memberships m where m.organization_id=org
        and m.user_id=auth.uid() and m.role='team_lead' and m.status='active')
    )) then raise exception 'NOT_PERMITTED' using errcode='42501'; end if;

  if target.role='recruitment_coordinator' then
    select m.user_id,coalesce(nullif(p.full_name,''),u.email) as name into manager
      from public.memberships m join auth.users u on u.id=m.user_id
      left join public.candidate_profiles p on p.user_id=m.user_id
      where m.organization_id=org and m.user_id=target.manager_id and m.status='active';
    if found then
      return jsonb_build_object('recipient',manager.user_id,'name',manager.name,
        'items',public.team_open_work(org,member));
    end if;
    if public.team_open_work(org,member)<>'[]'::jsonb then
      raise exception 'ACTIVE_REPORTING_MANAGER_REQUIRED';
    end if;
  end if;
  return jsonb_build_object('recipient',null,'name',null,'items','[]'::jsonb);
end
$$;

create function public.move_team_open_work(org uuid, source_user uuid, target_user uuid, work jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.candidates c set owner_id=target_user
    where c.organization_id=org and c.owner_id=source_user
      and work @> jsonb_build_array(jsonb_build_object('kind','candidate','id',c.id));

  -- A card can be owned by someone other than the coordinator of a specific placement.
  insert into public.candidate_access(candidate_id,user_id)
    select distinct c.id,target_user from public.candidate_placements p
    join public.candidates c on c.id=p.candidate_id
    where p.organization_id=org and c.owner_id<>target_user and c.visibility='personal'
      and work @> jsonb_build_array(jsonb_build_object('kind','placement','id',p.id))
    on conflict do nothing;

  insert into public.recruitment_followups(placement_id,coordinator)
    select p.id,target_user from public.candidate_placements p where p.organization_id=org
      and work @> jsonb_build_array(jsonb_build_object('kind','placement','id',p.id))
    on conflict (placement_id) do update
      set coordinator=excluded.coordinator,revision=gen_random_uuid();

  update public.applications a set handler_id=target_user from public.jobs j
    where j.id=a.job_id and j.organization_id=org and a.handler_id=source_user
      and work @> jsonb_build_array(jsonb_build_object('kind','application','id',a.id));

  update public.recruitment_tasks t set assigned_to=target_user
    where t.organization_id=org and coalesce(t.assigned_to,t.created_by)=source_user and not t.done
      and work @> jsonb_build_array(jsonb_build_object('kind','task','id',t.id));

  insert into public.management_audit(organization_id,actor_id,entity_type,entity_id,action,details)
    select org,auth.uid(),'candidates',related.id,'team_handover',
      jsonb_build_object('from',source_user,'to',target_user)
    from (
      select c.id from public.candidates c where c.organization_id=org
        and work @> jsonb_build_array(jsonb_build_object('kind','candidate','id',c.id))
      union
      select p.candidate_id from public.candidate_placements p where p.organization_id=org
        and work @> jsonb_build_array(jsonb_build_object('kind','placement','id',p.id))
    ) related;
end
$$;

create function public.lock_team_open_work(org uuid, work jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform c.id from public.candidates c where c.organization_id=org
    and work @> jsonb_build_array(jsonb_build_object('kind','candidate','id',c.id))
    order by c.id for update;
  perform p.id from public.candidate_placements p where p.organization_id=org
    and work @> jsonb_build_array(jsonb_build_object('kind','placement','id',p.id))
    order by p.id for update;
  perform f.id from public.recruitment_followups f join public.candidate_placements p on p.id=f.placement_id
    where p.organization_id=org and work @> jsonb_build_array(jsonb_build_object('kind','placement','id',p.id))
    order by f.id for update of f;
  perform a.id from public.applications a join public.jobs j on j.id=a.job_id where j.organization_id=org
    and work @> jsonb_build_array(jsonb_build_object('kind','application','id',a.id))
    order by a.id for update of a;
  perform t.id from public.recruitment_tasks t where t.organization_id=org
    and work @> jsonb_build_array(jsonb_build_object('kind','task','id',t.id))
    order by t.id for update;
end
$$;

alter function public.set_member_status(uuid,uuid,text) rename to set_member_status_legacy;
revoke all on function public.set_member_status_legacy(uuid,uuid,text) from public,anon,authenticated;

create function public.close_team_member(org uuid, member uuid, expected jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare
  actual jsonb;
  recipient uuid;
begin
  perform m.user_id from public.memberships m where m.organization_id=org order by m.user_id for update;
  actual := public.preview_team_closure(org,member);
  if actual is distinct from expected then raise exception 'HANDOVER_PREVIEW_CHANGED'; end if;
  perform public.lock_team_open_work(org,actual->'items');
  actual := public.preview_team_closure(org,member);
  if actual is distinct from expected then raise exception 'HANDOVER_PREVIEW_CHANGED'; end if;
  recipient := (actual->>'recipient')::uuid;
  if recipient is null then
    perform public.set_member_status_legacy(org,member,'closed');
    return;
  end if;

  perform public.move_team_open_work(org,member,recipient,actual->'items');
  if actual->'items'<>'[]'::jsonb then
    insert into public.team_work_handovers(organization_id,former_member,recipient,items)
      values(org,member,recipient,actual->'items');
  end if;
  update public.memberships set status='closed' where organization_id=org and user_id=member;
  update public.candidates set visibility='shared'
    where organization_id=org and owner_id=member and visibility='personal' and merged_into is null;
end
$$;

create function public.set_member_status(org uuid,member uuid,new_status text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if new_status='closed' then
    perform m.user_id from public.memberships m where m.organization_id=org order by m.user_id for update;
    if public.preview_team_closure(org,member)->'items'<>'[]'::jsonb then
      raise exception 'HANDOVER_PREVIEW_REQUIRED';
    end if;
  end if;
  perform public.set_member_status_legacy(org,member,new_status);
end
$$;

create function public.list_team_handovers(org uuid)
returns table(id uuid, former_name text, created_at timestamptz, items jsonb)
language sql stable security definer set search_path='' as $$
  with current_work as materialized (
    select public.team_open_work(org,auth.uid()) as items
    where exists(select 1 from public.team_work_handovers h
      where h.organization_id=org and h.recipient=auth.uid() and h.forwarded_to is null)
      and public.org_capability(org,'team.configure')
  )
  select h.id,coalesce(nullif(p.full_name,''),u.email),h.created_at,(
    select coalesce(jsonb_agg(item),'[]'::jsonb)
    from jsonb_array_elements(w.items) item
    where h.items @> jsonb_build_array(item - 'label')
  )
  from current_work w cross join public.team_work_handovers h join auth.users u on u.id=h.former_member
  left join public.candidate_profiles p on p.user_id=h.former_member
  where h.organization_id=org and h.recipient=auth.uid() and h.forwarded_to is null
    and public.org_capability(org,'team.configure')
  order by h.created_at desc
$$;

create function public.forward_team_handover(org uuid, handover uuid, new_owner uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
  entry public.team_work_handovers;
  available jsonb;
begin
  perform m.user_id from public.memberships m where m.organization_id=org order by m.user_id for update;
  select * into entry from public.team_work_handovers h
    where h.organization_id=org and h.id=handover and h.recipient=auth.uid()
      and h.forwarded_to is null for update;
  if not found or not public.org_capability(org,'team.configure') or not exists (
    select 1 from public.memberships m where m.organization_id=org and m.user_id=new_owner
      and m.manager_id=auth.uid() and m.role='recruitment_coordinator' and m.status='active'
  ) then raise exception 'NOT_PERMITTED' using errcode='42501'; end if;

  perform public.lock_team_open_work(org,entry.items);
  select coalesce(jsonb_agg(item),'[]'::jsonb) into available
    from jsonb_array_elements(public.team_open_work(org,auth.uid())) item
    where entry.items @> jsonb_build_array(item - 'label');
  perform public.move_team_open_work(org,auth.uid(),new_owner,available);
  update public.team_work_handovers set forwarded_to=new_owner where id=handover;
end
$$;

alter function public.candidate_activity_rows(uuid) rename to candidate_activity_rows_before_handover;
create function public.candidate_activity_rows(candidate uuid)
returns table(id text,source text,kind text,title text,occurred_at timestamptz,source_date_text text,
 author_label text,body text,job_key text,job_label text,client_label text,document_id uuid)
language sql stable security definer set search_path='' as $$
  select * from public.candidate_activity_rows_before_handover(candidate)
  union all
  select 'handover:'||a.id,'native','team_handover','',a.created_at,'',
    coalesce(actor.full_name,''),coalesce(nullif(recipient.full_name,''),nullif(profile.full_name,''),''),
    '','','',null::uuid
  from public.management_audit a
  join public.candidates c on c.id=a.entity_id and c.organization_id=a.organization_id
  left join public.account_settings actor on actor.user_id=a.actor_id
  left join public.account_settings recipient on recipient.user_id::text=a.details->>'to'
  left join public.candidate_profiles profile on profile.user_id::text=a.details->>'to'
  where c.id=candidate and a.entity_type='candidates' and a.action='team_handover'
$$;
revoke all on function public.candidate_activity_rows(uuid) from public,anon,authenticated;

revoke all on function public.team_open_work(uuid,uuid),public.move_team_open_work(uuid,uuid,uuid,jsonb),
  public.lock_team_open_work(uuid,jsonb),
  public.preview_team_closure(uuid,uuid),public.close_team_member(uuid,uuid,jsonb),
  public.list_team_handovers(uuid),public.forward_team_handover(uuid,uuid,uuid),
  public.set_member_status(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.preview_team_closure(uuid,uuid),public.close_team_member(uuid,uuid,jsonb),
  public.list_team_handovers(uuid),public.forward_team_handover(uuid,uuid,uuid),
  public.set_member_status(uuid,uuid,text) to authenticated;
commit;
