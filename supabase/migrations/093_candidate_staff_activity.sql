begin;

create table public.candidate_staff_events (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references public.candidates on delete cascade,
  actor_id uuid references auth.users on delete set null,
  job_id uuid,
  kind text not null check (kind in ('phone_call','phone_no_answer','email_sent','screening_passed',
    'screening_rejected','candidate_correction','candidate_created','candidate_details_updated',
    'candidate_summary_updated','candidate_languages_updated','candidate_roles_updated','candidate_search_status')),
  body text not null default '' check (length(body)<=4000),
  occurred_at timestamptz not null default clock_timestamp()
);
create index candidate_staff_events_timeline_idx on public.candidate_staff_events(candidate_id,occurred_at desc);
alter table public.candidate_staff_events enable row level security;
revoke all on public.candidate_staff_events from public,anon,authenticated;

create function public.log_candidate_staff_event(candidate uuid, event_kind text, note text default '', vacancy uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  c public.candidates;
  event_id uuid;
begin
  select * into c from public.candidates where id=candidate and merged_into is null;
  if not found or not public.can_read_candidate(candidate) or not public.org_capability(c.organization_id,'candidates.write') then
    raise exception 'NOT_PERMITTED' using errcode='42501';
  end if;
  if event_kind is null or event_kind not in ('phone_call','phone_no_answer','email_sent','screening_passed','screening_rejected','candidate_correction') then
    raise exception 'INVALID_EVENT_TYPE';
  end if;
  if vacancy is not null and not exists (
    select 1 from public.candidate_placements p join public.jobs j on j.id=p.job_id
    where p.candidate_id=candidate and p.job_id=vacancy and j.organization_id=c.organization_id
      and public.can_manage_placement(p.id)
  ) then raise exception 'NOT_PERMITTED' using errcode='42501'; end if;
  insert into public.candidate_staff_events(candidate_id,actor_id,job_id,kind,body)
  values(candidate,auth.uid(),vacancy,event_kind,trim(coalesce(note,''))) returning id into event_id;
  return event_id;
end;
$$;

create table public.organization_candidate_status_names (
  organization_id uuid not null references public.organizations on delete cascade,
  status_key text not null check (status_key in ('unknown','looking','not_looking','later')),
  lang text not null check (lang in ('he','en')),
  label text not null check (length(trim(label)) between 1 and 80),
  primary key (organization_id,status_key,lang)
);
alter table public.organization_candidate_status_names enable row level security;
revoke all on public.organization_candidate_status_names from public,anon,authenticated;

create function public.candidate_status_names(org uuid, language_code text)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_object_agg(n.status_key,n.label),'{}'::jsonb)
  from public.organization_candidate_status_names n
  where n.organization_id=org and n.lang=language_code and public.is_member(org)
$$;

create function public.rename_candidate_status(org uuid, new_status text, language_code text, new_label text)
returns void language plpgsql security definer set search_path='' as $$
declare status_label text := trim(coalesce(new_label,''));
begin
  if not public.org_capability(org,'organization.manage') then
    raise exception 'NOT_PERMITTED' using errcode='42501';
  end if;
  if new_status is null or new_status not in ('unknown','looking','not_looking','later')
    or language_code is null or language_code not in ('he','en') or length(status_label)>80 then
    raise exception 'INVALID_STATUS_NAME';
  end if;
  if status_label='' then
    delete from public.organization_candidate_status_names n
    where n.organization_id=org and n.status_key=new_status and n.lang=language_code;
  else
    insert into public.organization_candidate_status_names(organization_id,status_key,lang,label)
    values(org,new_status,language_code,status_label)
    on conflict (organization_id,status_key,lang) do update set label=excluded.label;
  end if;
end;
$$;

create function public.set_candidate_search_status(candidate uuid, new_status text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not public.can_read_candidate(candidate) then
    raise exception 'NOT_PERMITTED' using errcode='42501';
  end if;
  if new_status is null or new_status not in ('unknown','looking','not_looking','later') then
    raise exception 'INVALID_CANDIDATE_STATUS';
  end if;
  update public.candidates c set search_status=new_status
  where c.id=candidate and c.merged_into is null and c.search_status is distinct from new_status
    and public.can_read_candidate(c.id);
end;
$$;

-- Older clients can omit the field when editing other profile details.
do $$
declare
  definition text := pg_get_functiondef('public.save_candidate_professional_before_source_details(uuid,jsonb)'::regprocedure);
  old_assignment text := 'search_status=coalesce(nullif(details->>''search_status'',''''),''unknown'')';
begin
  if length(definition)-length(replace(definition,old_assignment,''))<>length(old_assignment) then
    raise exception 'Unexpected candidate profile definition';
  end if;
  execute replace(definition,old_assignment,$assignment$search_status=case when details?'search_status'
    then coalesce(nullif(details->>'search_status',''),'unknown') else c.search_status end$assignment$);
end;
$$;

create function public.record_candidate_profile_events()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  events text[] := array[]::text[];
begin
  if actor is null or new.merged_into is not null then return new; end if;
  if tg_op='INSERT' then
    events := array['candidate_created'];
  else
    if row(new.full_name,new.email,new.phone,new.city,new.region,new.visibility,new.skills,new.education,
      new.current_company,new.previous_companies,new.previous_roles,new.experience,new.experience_years,new.availability)
      is distinct from row(old.full_name,old.email,old.phone,old.city,old.region,old.visibility,old.skills,old.education,
      old.current_company,old.previous_companies,old.previous_roles,old.experience,old.experience_years,old.availability) then
      events := array_append(events,'candidate_details_updated');
    end if;
    if new.headline is distinct from old.headline then events := array_append(events,'candidate_summary_updated'); end if;
    if new.languages is distinct from old.languages then events := array_append(events,'candidate_languages_updated'); end if;
    if new.search_status is distinct from old.search_status then
      insert into public.candidate_staff_events(candidate_id,actor_id,kind,body)
      values(new.id,actor,'candidate_search_status',old.search_status||' → '||new.search_status);
    end if;
  end if;
  insert into public.candidate_staff_events(candidate_id,actor_id,kind)
  select new.id,actor,kind from unnest(events) as kind;
  return new;
end;
$$;
create trigger candidate_profile_events after insert or update on public.candidates
  for each row execute function public.record_candidate_profile_events();

create function public.record_candidate_role_events()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is not null and (tg_op<>'UPDATE' or row(new.role_id,new.active,new.confirmed_at)
    is distinct from row(old.role_id,old.active,old.confirmed_at)) then
    insert into public.candidate_staff_events(candidate_id,actor_id,kind)
    values(coalesce(new.candidate_id,old.candidate_id),auth.uid(),'candidate_roles_updated');
  end if;
  return null;
end;
$$;
create trigger candidate_role_events after insert or update or delete on public.candidate_interests
  for each row execute function public.record_candidate_role_events();

-- Feed all new events into the existing scope, search, job filter and pagination.
do $$
declare
  definition text := pg_get_functiondef('public.candidate_activity_rows(uuid)'::regprocedure);
  closing text := E'\n$function$';
begin
  if length(definition)-length(replace(definition,closing,''))<>length(closing) then
    raise exception 'Unexpected candidate activity definition';
  end if;
  execute replace(definition,closing,$events$
    union all
    select 'staff:'||e.id,'native',e.kind,'',e.occurred_at,'',coalesce(a.full_name,''),e.body,
      coalesce(j.id::text,''),coalesce(j.title,''),coalesce(cl.name,''),null::uuid
    from public.candidate_staff_events e
    left join public.account_settings a on a.user_id=e.actor_id
    left join public.jobs j on j.id=e.job_id
    left join public.agency_clients cl on cl.id=j.client_id
    where e.candidate_id=candidate and (e.job_id is null or exists (
      select 1 from public.candidate_placements p where p.candidate_id=candidate and p.job_id=e.job_id
        and public.can_manage_placement(p.id)
    ))$events$||closing);
end;
$$;

revoke all on function public.log_candidate_staff_event(uuid,text,text,uuid),
  public.record_candidate_profile_events(),public.record_candidate_role_events(),public.candidate_status_names(uuid,text),
  public.rename_candidate_status(uuid,text,text,text),public.set_candidate_search_status(uuid,text)
  from public,anon,authenticated;
grant execute on function public.log_candidate_staff_event(uuid,text,text,uuid),public.candidate_status_names(uuid,text),
  public.rename_candidate_status(uuid,text,text,text),public.set_candidate_search_status(uuid,text) to authenticated;

commit;
