begin;

-- Both sets of counts and the per-day list use the same registration cohort.
create view public.verified_candidate_registrations as
select u.id, u.created_at
from auth.users u
where u.raw_user_meta_data->>'account_type'='candidate'
  and u.email_confirmed_at is not null
  and u.deleted_at is null
  and coalesce(u.raw_app_meta_data->>'is_test','false')<>'true'
  and split_part(lower(u.email),'@',2) !~ '(^|\.)(invalid|test|example\.(com|net|org))$';

revoke all on public.verified_candidate_registrations from public,anon,authenticated;

create or replace function public.public_registered_candidate_count() returns bigint
language sql stable security definer set search_path='' as $$
  select count(*) from public.verified_candidate_registrations
$$;

create or replace function public.candidate_population() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.is_platform_admin() then raise exception 'Not permitted'; end if;
  return jsonb_build_object(
    'registered_candidate_accounts',public.public_registered_candidate_count(),
    'candidate_profiles',(select count(*) from public.candidate_profiles),
    'organization_records',(select count(*) from public.candidates where merged_into is null),
    'archived_records',(select count(*) from public.candidates where merged_into is not null),
    'unique_emails',(
      select count(distinct email) from (
        select lower(trim(c.email)) as email from public.candidates c where c.merged_into is null
        union select lower(trim(u.email)) from public.candidate_profiles p join auth.users u on u.id=p.user_id
        union select lower(trim(u.email)) from auth.users u where u.raw_user_meta_data->>'account_type'='candidate'
      ) people
    )
  );
end $$;

create or replace function public.platform_registered_candidate_accounts(page_offset integer default 0)
returns table (registration_date date, verified_count bigint, pending_count bigint)
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Not permitted' using errcode='42501';
  end if;

  return query
  select (r.created_at at time zone 'Asia/Jerusalem')::date,count(*),0::bigint
  from public.verified_candidate_registrations r
  group by 1
  order by 1 desc nulls last
  limit 51 offset greatest(0,coalesce(page_offset,0));
end $$;

create or replace function public.platform_candidate_registration_names(registration_day date, page_offset integer default 0)
returns table (display_name text, email_verified boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Not permitted' using errcode='42501';
  end if;

  return query
  select case when strpos(n.display_name,'@')=0 then left(n.display_name,160) else '' end,
    true
  from public.verified_candidate_registrations r
  join auth.users u on u.id=r.id
  left join public.candidate_profiles p on p.user_id=r.id
  left join public.account_settings s on s.user_id=r.id
  cross join lateral (
    select coalesce(nullif(trim(p.full_name),''),nullif(trim(s.full_name),''),nullif(trim(u.raw_user_meta_data->>'full_name'),''),'')
  ) as n(display_name)
  where (r.created_at at time zone 'Asia/Jerusalem')::date is not distinct from registration_day
  order by r.created_at desc nulls last,r.id desc
  limit 51 offset greatest(0,coalesce(page_offset,0));
end $$;

commit;
