begin;

alter table public.candidates
  add column desired_employment_scope text not null default ''
    check (desired_employment_scope in ('','full-time','part-time')),
  add column latest_role_title text not null default '' check (length(latest_role_title)<=240),
  add column latest_role_details text not null default '' check (length(latest_role_details)<=4000);

create or replace function public.save_candidate_professional(candidate uuid, details jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform public.save_candidate_professional_before_cv(candidate,details);
  if details ?| array['experience','previous_roles','desired_employment_scope','latest_role_title','latest_role_details'] then
    update public.candidates
    set experience=case when details?'experience' then coalesce(details->>'experience','') else experience end,
        previous_roles=case when details?'previous_roles' then coalesce(details->>'previous_roles','') else previous_roles end,
        desired_employment_scope=case when details?'desired_employment_scope' then coalesce(details->>'desired_employment_scope','') else desired_employment_scope end,
        latest_role_title=case when details?'latest_role_title' then coalesce(details->>'latest_role_title','') else latest_role_title end,
        latest_role_details=case when details?'latest_role_details' then coalesce(details->>'latest_role_details','') else latest_role_details end
    where id=candidate;
  end if;
end;
$$;

do $migration$
declare target regprocedure; definition text;
  anchor text := $anchor$and (coalesce($2->>'status','')='' or c.search_status=$2->>'status')$anchor$;
begin
  foreach target in array array[
    'public.search_candidate_pool(uuid,jsonb,integer)'::regprocedure,
    'public.search_good_job_workspace_pool(uuid,jsonb,integer)'::regprocedure
  ] loop
    definition:=pg_get_functiondef(target);
    if length(definition)-length(replace(definition,anchor,''))<>length(anchor) then
      raise exception 'Unexpected candidate search definition: %',target;
    end if;
    execute replace(definition,anchor,anchor || $filter$
      and (coalesce($2->>'desired_employment_scope','')='' or c.desired_employment_scope=$2->>'desired_employment_scope')$filter$);
  end loop;
end;
$migration$;

notify pgrst, 'reload schema';

commit;
