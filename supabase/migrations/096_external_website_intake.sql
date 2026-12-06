begin;

alter table public.good_job_intake_config
  add column channel text not null default 'wordpress' check (channel in ('wordpress','external')),
  add column field_map jsonb not null default '{}' check (jsonb_typeof(field_map)='object'),
  add column last_receipt_at timestamptz,
  add column last_receipt text check (last_receipt in ('test_passed','received','invalid_submission','unavailable')),
  add column last_receipt_has_cv boolean,
  add column last_receipt_endpoint text check (last_receipt_endpoint in ('api','webhook')),
  drop constraint good_job_intake_config_pkey,
  add primary key (organization_id,channel);

create or replace function public.website_intake_settings(org uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not public.org_capability(org,'organization.manage') then raise exception 'NOT_PERMITTED' using errcode='42501'; end if;
  return (select jsonb_build_object('domain',c.integration,'active',public.resolve_website_intake(c.token_digest)=org)
    from public.good_job_intake_config c where c.organization_id=org and c.channel='wordpress');
end;
$$;

create or replace function public.set_website_intake(org uuid, domain text, digest text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not public.org_capability(org,'organization.manage') then raise exception 'NOT_PERMITTED' using errcode='42501'; end if;
  if digest is null then
    delete from public.good_job_intake_config c where c.organization_id=org and c.channel='wordpress';
    return;
  end if;
  if not exists(select 1 from public.memberships m where m.organization_id=org
    and m.user_id=auth.uid() and m.status='active' and m.role='org_admin') then
    raise exception 'NOT_PERMITTED' using errcode='42501';
  end if;
  if domain is null or length(domain)>253 or lower(domain) !~ '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z0-9]([a-z0-9-]*[a-z0-9])?$' or digest !~ '^[0-9a-f]{64}$' then
    raise exception 'INVALID_CONNECTION' using errcode='22023';
  end if;
  insert into public.good_job_intake_config(organization_id,channel,integration,token_digest,intake_actor)
  values(org,'wordpress',lower(domain),digest,auth.uid())
  on conflict (organization_id,channel) do update set integration=excluded.integration, token_digest=excluded.token_digest, intake_actor=excluded.intake_actor;
end;
$$;

create function public.external_website_intake_settings(org uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not public.org_capability(org,'organization.manage') then raise exception 'NOT_PERMITTED' using errcode='42501'; end if;
  return (select jsonb_build_object('domain',c.integration,'active',coalesce(public.resolve_website_intake(c.token_digest)=org,false),
    'mapping',c.field_map,'last_receipt',c.last_receipt,'last_receipt_at',c.last_receipt_at,
    'last_receipt_has_cv',c.last_receipt_has_cv,'last_receipt_endpoint',c.last_receipt_endpoint)
    from public.good_job_intake_config c where c.organization_id=org and c.channel='external');
end;
$$;

create function public.save_external_website_intake(org uuid, domain text, mapping jsonb, new_digest text default null)
returns void language plpgsql security definer set search_path='' as $$
declare
  required_keys constant text[] := array['full_name','email','desired_work_field','desired_work_region'];
  allowed_keys constant text[] := required_keys || array['cv'];
begin
  if not public.org_capability(org,'organization.manage') or not exists(select 1 from public.memberships m
    where m.organization_id=org and m.user_id=auth.uid() and m.status='active' and m.role='org_admin') then
    raise exception 'NOT_PERMITTED' using errcode='42501';
  end if;
  if domain is null or length(domain)>253 or lower(domain) !~ '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z0-9]([a-z0-9-]*[a-z0-9])?$'
    or jsonb_typeof(mapping) is distinct from 'object' or not(mapping ?& required_keys)
    or (new_digest is not null and new_digest !~ '^[0-9a-f]{64}$') then
    raise exception 'INVALID_CONNECTION' using errcode='22023';
  end if;
  if exists(select 1 from jsonb_each(mapping) e(key,value) where not(e.key=any(allowed_keys)) or jsonb_typeof(e.value)<>'string'
      or length(trim(e.value#>>'{}')) not between 1 and 120 or (e.value#>>'{}') ~ '[[:cntrl:]]'
      or (e.value#>>'{}') ~ '(^|\.)(__proto__|constructor|prototype)(\.|$)')
    or (select count(*) from jsonb_each(mapping)) <> (select count(distinct trim(value)) from jsonb_each_text(mapping)) then
    raise exception 'INVALID_MAPPING' using errcode='22023';
  end if;
  if new_digest is null then
    update public.good_job_intake_config c set integration=lower(domain),field_map=mapping,
      last_receipt=null,last_receipt_at=null,last_receipt_has_cv=null,last_receipt_endpoint=null
      where c.organization_id=org and c.channel='external';
    if not found then raise exception 'NOT_CONNECTED' using errcode='22023'; end if;
  else
    insert into public.good_job_intake_config(organization_id,channel,integration,token_digest,intake_actor,field_map)
    values(org,'external',lower(domain),new_digest,auth.uid(),mapping)
    on conflict(organization_id,channel) do update set integration=excluded.integration,token_digest=excluded.token_digest,
      intake_actor=excluded.intake_actor,field_map=excluded.field_map,
      last_receipt=null,last_receipt_at=null,last_receipt_has_cv=null,last_receipt_endpoint=null;
  end if;
end;
$$;

create function public.disconnect_external_website_intake(org uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not public.org_capability(org,'organization.manage') then raise exception 'NOT_PERMITTED' using errcode='42501'; end if;
  delete from public.good_job_intake_config c where c.organization_id=org and c.channel='external';
end;
$$;

create function public.resolve_external_website_intake(digest text)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('organization_id',c.organization_id,'mapping',c.field_map)
    from public.good_job_intake_config c where c.token_digest=digest and c.channel='external'
      and c.organization_id=public.resolve_website_intake(digest)
$$;

create function public.record_external_website_intake(digest text, expected_org uuid, receipt text, has_cv boolean, endpoint text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  update public.good_job_intake_config c set last_receipt=receipt,last_receipt_at=clock_timestamp(),
    last_receipt_has_cv=has_cv,last_receipt_endpoint=endpoint
    where c.token_digest=digest and c.organization_id=expected_org and c.channel='external'
      and c.organization_id=public.resolve_website_intake(digest);
  return found;
end;
$$;

revoke all on function public.external_website_intake_settings(uuid), public.save_external_website_intake(uuid,text,jsonb,text),
  public.disconnect_external_website_intake(uuid), public.resolve_external_website_intake(text),
  public.record_external_website_intake(text,uuid,text,boolean,text) from public,anon,authenticated;
grant execute on function public.external_website_intake_settings(uuid), public.save_external_website_intake(uuid,text,jsonb,text),
  public.disconnect_external_website_intake(uuid) to authenticated;
grant execute on function public.resolve_external_website_intake(text), public.record_external_website_intake(text,uuid,text,boolean,text) to service_role;

commit;
