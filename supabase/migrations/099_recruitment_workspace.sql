begin;

create table public.recruitment_workspace_settings (
  organization_id uuid primary key references public.organizations on delete cascade,
  stage_names jsonb not null default '{"he":{},"en":{}}',
  fields jsonb not null default '[]'
);

-- Recruiting notes and fields must be kept outside candidate-facing application rows.
create table public.recruitment_followups (
  id uuid primary key default gen_random_uuid(),
  application_id uuid unique references public.applications on delete cascade,
  placement_id uuid unique references public.candidate_placements on delete cascade,
  coordinator uuid references auth.users on delete set null,
  next_action text not null default '' check (length(next_action)<=240),
  due_date date,
  field_values jsonb not null default '{}',
  revision uuid not null default gen_random_uuid(),
  check (num_nonnulls(application_id,placement_id)=1)
);

alter table public.recruitment_workspace_settings enable row level security;
alter table public.recruitment_followups enable row level security;
revoke all on public.recruitment_workspace_settings, public.recruitment_followups from public,anon,authenticated;

create function public.recruitment_workspace_config(org uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select case when public.is_member(org) then coalesce(
    (select jsonb_build_object('stage_names',s.stage_names,'fields',s.fields)
      from public.recruitment_workspace_settings s where s.organization_id=org),
    '{"stage_names":{"he":{},"en":{}},"fields":[]}'::jsonb)
  end
$$;

create function public.save_recruitment_workspace_config(
  org uuid, language_code text, names jsonb, field_definitions jsonb, previous jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  stages constant text[] := array['submitted','reviewing','interview','offer','hired','rejected','withdrawn'];
  field jsonb;
  key text;
  value text;
  current_fields jsonb;
  current_names jsonb;
begin
  if not public.org_capability(org,'organization.manage') then
    raise exception 'NOT_PERMITTED' using errcode='42501';
  end if;
  if language_code is null or language_code not in ('he','en')
    or jsonb_typeof(names) is distinct from 'object'
    or jsonb_typeof(field_definitions) is distinct from 'array' then
    raise exception 'INVALID_RECRUITMENT_SETTINGS';
  end if;
  if jsonb_array_length(field_definitions)>20 then raise exception 'TOO_MANY_FIELDS'; end if;
  for key,value in select * from jsonb_each_text(names) loop
    if not key=any(stages) or jsonb_typeof(names->key)<>'string' or length(trim(value)) not between 1 and 80 then
      raise exception 'INVALID_STAGE_NAME';
    end if;
  end loop;
  for field in select * from jsonb_array_elements(field_definitions) loop
    if jsonb_typeof(field) is distinct from 'object'
      or coalesce(field->>'id','') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      or coalesce(length(trim(field->>'label_he')),0)>80
      or coalesce(length(trim(field->>'label_en')),0)>80
      or coalesce(nullif(trim(field->>'label_he'),''),nullif(trim(field->>'label_en'),'')) is null
      or coalesce(field->>'required_stage','') <> all(array['', 'submitted','reviewing','interview','offer','hired','rejected']) then
      raise exception 'INVALID_RECRUITMENT_FIELD';
    end if;
  end loop;
  if (select count(distinct f->>'id') from jsonb_array_elements(field_definitions) f)<>jsonb_array_length(field_definitions) then
    raise exception 'DUPLICATE_RECRUITMENT_FIELDS';
  end if;
  insert into public.recruitment_workspace_settings(organization_id) values(org) on conflict do nothing;
  select s.fields,s.stage_names into strict current_fields,current_names from public.recruitment_workspace_settings s
    where s.organization_id=org for update;
  if previous is distinct from jsonb_build_object('stage_names',current_names,'fields',current_fields) then
    raise exception 'RECRUITMENT_SETTINGS_CHANGED' using errcode='40001';
  end if;
  if exists(select 1 from jsonb_array_elements(current_fields) old
    where not exists(select 1 from jsonb_array_elements(field_definitions) new where new->>'id'=old->>'id')) then
    raise exception 'RECRUITMENT_FIELDS_CANNOT_BE_REMOVED';
  end if;
  update public.recruitment_workspace_settings s
  set stage_names=jsonb_set(s.stage_names,array[language_code],names),fields=field_definitions
  where s.organization_id=org;
  return public.recruitment_workspace_config(org);
end
$$;

create function public.recruitment_job_followups(job uuid)
returns table(record_id uuid,manual boolean,coordinator uuid,next_action text,due_date date,field_values jsonb,revision uuid)
language sql stable security definer set search_path='' as $$
  select r.application_id,false,r.coordinator,r.next_action,r.due_date,r.field_values,r.revision
  from public.recruitment_followups r join public.applications a on a.id=r.application_id
  where a.job_id=job and public.can_manage_application(a.id)
  union all
  select r.placement_id,true,r.coordinator,r.next_action,r.due_date,r.field_values,r.revision
  from public.recruitment_followups r join public.candidate_placements p on p.id=r.placement_id
  where p.job_id=job and public.can_manage_placement(p.id)
$$;

create function public.save_recruitment_followup(
  record_id uuid, manual boolean, next_action text, due_date date,
  field_values jsonb, coordinator uuid, update_coordinator boolean,
  previous_revision uuid, expected_stage text, target_stage text
) returns void language plpgsql security definer set search_path='' as $$
declare
  org uuid;
  current_stage text;
  definitions jsonb;
  stage_coordinator uuid;
  original_coordinator uuid;
  original_revision uuid;
begin
  if manual then
    select p.organization_id,p.status into org,current_stage from public.candidate_placements p
      where p.id=record_id and public.can_manage_placement(p.id) for update;
  else
    select j.organization_id,a.status into org,current_stage from public.applications a join public.jobs j on j.id=a.job_id
      where a.id=record_id and public.can_manage_application(a.id) for update of a;
  end if;
  if org is null or not public.org_capability(org,'candidates.write') then
    raise exception 'NOT_PERMITTED' using errcode='42501';
  end if;
  if current_stage='withdrawn' or length(trim(coalesce(next_action,'')))>240
    or jsonb_typeof(field_values) is distinct from 'object' then raise exception 'INVALID_FOLLOWUP'; end if;
  if current_stage is distinct from expected_stage then
    raise exception 'APPLICATION_STAGE_CHANGED' using errcode='40001';
  end if;
  select f.coordinator,f.revision into original_coordinator,original_revision from public.recruitment_followups f
    where (manual and f.placement_id=record_id) or (not manual and f.application_id=record_id);
  if previous_revision is distinct from original_revision then
    raise exception 'FOLLOWUP_CHANGED' using errcode='40001';
  end if;
  select s.fields into definitions from public.recruitment_workspace_settings s where s.organization_id=org;
  if exists(select 1 from jsonb_each(field_values) item where jsonb_typeof(item.value)<>'string'
    or length(item.value#>>'{}')>500
    or not exists(select 1 from jsonb_array_elements(definitions) f where f->>'id'=item.key)) then
    raise exception 'INVALID_FIELD_VALUE';
  end if;
  if manual then
    stage_coordinator := original_coordinator;
    if update_coordinator then
      if not public.org_capability(org,'candidates.all')
        and not (public.org_capability(org,'candidates.team')
          and (original_coordinator is null or public.manages_member(org,original_coordinator))
          and (coordinator is null or public.manages_member(org,coordinator))) then
        raise exception 'NOT_PERMITTED' using errcode='42501';
      end if;
      if coordinator is not null and not exists(select 1 from public.memberships m
        where m.organization_id=org and m.user_id=coordinator and m.status='active'
        and public.normalized_role(org,m.role) in ('org_admin','recruitment_manager','team_lead','recruitment_coordinator','hr_manager','internal_coordinator')) then
        raise exception 'INVALID_HANDLER';
      end if;
      stage_coordinator := coordinator;
    end if;
    insert into public.recruitment_followups(placement_id,coordinator,next_action,due_date,field_values)
    values(record_id,stage_coordinator,trim(coalesce(next_action,'')),due_date,field_values)
    on conflict (placement_id) do update set coordinator=excluded.coordinator,next_action=excluded.next_action,
      due_date=excluded.due_date,field_values=excluded.field_values,revision=excluded.revision;
    if target_stage is not null then update public.candidate_placements p set status=target_stage where p.id=record_id; end if;
  else
    insert into public.recruitment_followups(application_id,next_action,due_date,field_values)
    values(record_id,trim(coalesce(next_action,'')),due_date,field_values)
    on conflict (application_id) do update set next_action=excluded.next_action,due_date=excluded.due_date,
      field_values=excluded.field_values,revision=excluded.revision;
    if target_stage is not null then update public.applications a set status=target_stage where a.id=record_id; end if;
    if update_coordinator then perform public.assign_application(record_id,coordinator); end if;
  end if;
end
$$;

create function public.require_recruitment_stage_fields()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  org uuid;
  values_for_record jsonb;
begin
  if new.status is not distinct from old.status or new.status='withdrawn' then return new; end if;
  if tg_table_name='candidate_placements' then
    org := old.organization_id;
    select f.field_values into values_for_record from public.recruitment_followups f where f.placement_id=old.id;
  else
    select j.organization_id into org from public.jobs j where j.id=old.job_id;
    select f.field_values into values_for_record from public.recruitment_followups f where f.application_id=old.id;
  end if;
  if exists(select 1 from public.recruitment_workspace_settings s cross join lateral jsonb_array_elements(s.fields) f
    where s.organization_id=org and f->>'required_stage'=new.status
      and nullif(trim(values_for_record->>(f->>'id')),'') is null) then
    raise exception 'RECRUITMENT_STAGE_FIELDS_REQUIRED' using errcode='23514';
  end if;
  return new;
end
$$;

create trigger require_application_stage_fields before update of status on public.applications
  for each row execute function public.require_recruitment_stage_fields();
create trigger require_placement_stage_fields before update of status on public.candidate_placements
  for each row execute function public.require_recruitment_stage_fields();

create function public.audit_workspace_stage_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare org uuid;
begin
  if auth.uid() is null or new.status is not distinct from old.status then return new; end if;
  if tg_table_name='candidate_placements' then
    org := old.organization_id;
  else
    select j.organization_id into org from public.jobs j where j.id=old.job_id;
  end if;
  if org is not null and public.org_capability(org,'candidates.write') then
    insert into public.management_audit(organization_id,actor_id,entity_type,entity_id,action,details)
      values(org,auth.uid(),tg_table_name,old.id,'stage_change',jsonb_build_object('from',old.status,'to',new.status));
  end if;
  return new;
end
$$;

create trigger audit_application_stage_change after update of status on public.applications
  for each row execute function public.audit_workspace_stage_change();
create trigger audit_placement_stage_change after update of status on public.candidate_placements
  for each row execute function public.audit_workspace_stage_change();

revoke all on function public.recruitment_workspace_config(uuid),
  public.save_recruitment_workspace_config(uuid,text,jsonb,jsonb,jsonb),
  public.recruitment_job_followups(uuid),public.save_recruitment_followup(uuid,boolean,text,date,jsonb,uuid,boolean,uuid,text,text),
  public.require_recruitment_stage_fields(),public.audit_workspace_stage_change() from public,anon,authenticated;
grant execute on function public.recruitment_workspace_config(uuid),
  public.save_recruitment_workspace_config(uuid,text,jsonb,jsonb,jsonb),
  public.recruitment_job_followups(uuid),public.save_recruitment_followup(uuid,boolean,text,date,jsonb,uuid,boolean,uuid,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
