begin;

create function public.platform_registration_metric_details(
  metric text, from_day date, through_day date, page_offset integer default 0
)
returns table (
  visit_date date, visitor_count bigint, display_name text,
  registered_at timestamptz, verified_at timestamptz, organization_kind text
)
language plpgsql stable security definer set search_path='' as $$
declare
  start_at timestamptz;
  end_at timestamptz;
begin
  if not public.is_platform_admin() then
    raise exception 'Not permitted' using errcode='42501';
  end if;
  if from_day is null or through_day is null or through_day<from_day or through_day-from_day>365
    or page_offset is null or page_offset<0
    or metric is null or metric not in ('visitors','signups','verifications','organizations') then
    raise exception 'Invalid report parameters' using errcode='22023';
  end if;

  start_at:=from_day::timestamp at time zone 'Asia/Jerusalem';
  end_at:=(through_day+1)::timestamp at time zone 'Asia/Jerusalem';

  if metric='visitors' then
    return query
    select v.visit_day,count(*),null::text,null::timestamptz,null::timestamptz,null::text
    from public.platform_public_visit_days v
    where v.visit_day between from_day and through_day
    group by v.visit_day
    order by v.visit_day desc
    limit 51 offset page_offset;
  elsif metric='organizations' then
    return query
    select null::date,null::bigint,o.name,o.created_at,null::timestamptz,o.kind::text
    from public.organizations o
    where o.created_at>=start_at and o.created_at<end_at
    order by o.created_at desc,o.id desc
    limit 51 offset page_offset;
  else
    return query
    select null::date,null::bigint,
      case when strpos(n.name,'@')=0 then left(n.name,160) else '' end,
      u.created_at,u.email_confirmed_at,null::text
    from auth.users u
    left join public.candidate_profiles p on p.user_id=u.id
    left join public.account_settings s on s.user_id=u.id
    cross join lateral (
      select coalesce(nullif(trim(p.full_name),''),nullif(trim(s.full_name),''),
        nullif(trim(u.raw_user_meta_data->>'full_name'),''),'') as name
    ) n
    cross join lateral (
      select case when metric='verifications' then u.email_confirmed_at else u.created_at end as happened_at
    ) event
    -- Match platform_registration_metrics so details reconcile with the summary.
    where u.raw_user_meta_data->>'account_type'='candidate' and u.deleted_at is null
      and coalesce(u.raw_app_meta_data->>'is_test','false')<>'true'
      and split_part(lower(u.email),'@',2) !~ '(^|\.)(invalid|test|example\.(com|net|org))$'
      and event.happened_at>=start_at and event.happened_at<end_at
    order by event.happened_at desc,u.id desc
    limit 51 offset page_offset;
  end if;
end;
$$;

revoke all on function public.platform_registration_metric_details(text,date,date,integer) from public,anon,authenticated;
grant execute on function public.platform_registration_metric_details(text,date,date,integer) to authenticated;

commit;
