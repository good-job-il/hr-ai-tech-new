begin;

create table public.platform_public_visit_days (
  visit_day date not null,
  visitor_key uuid not null,
  primary key (visit_day,visitor_key)
);
alter table public.platform_public_visit_days enable row level security;
revoke all on public.platform_public_visit_days from public,anon,authenticated;
grant insert,update,select on public.platform_public_visit_days to service_role;

create function public.platform_registration_metrics(from_day date,through_day date)
returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  start_at timestamptz;
  end_at timestamptz;
  totals jsonb;
begin
  if not public.is_platform_admin() then raise exception 'Not permitted' using errcode='42501';end if;
  if from_day is null or through_day is null or through_day<from_day or through_day-from_day>365 then
    raise exception 'Invalid date range' using errcode='22023';
  end if;
  start_at:=from_day::timestamp at time zone 'Asia/Jerusalem';
  end_at:=(through_day+1)::timestamp at time zone 'Asia/Jerusalem';
  select jsonb_build_object(
    'candidate_signups',count(*) filter(where u.created_at>=start_at and u.created_at<end_at),
    'candidate_verifications',count(*) filter(where u.email_confirmed_at>=start_at and u.email_confirmed_at<end_at)
  ) into totals
  from auth.users u
  where u.raw_user_meta_data->>'account_type'='candidate' and u.deleted_at is null
    and coalesce(u.raw_app_meta_data->>'is_test','false')<>'true'
    and split_part(lower(u.email),'@',2) !~ '(^|\.)(invalid|test|example\.(com|net|org))$'
    and (u.created_at>=start_at and u.created_at<end_at or u.email_confirmed_at>=start_at and u.email_confirmed_at<end_at);
  return totals||jsonb_build_object(
    'organization_signups',(select count(*) from public.organizations where created_at>=start_at and created_at<end_at),
    'unique_browsers',(select count(distinct visitor_key) from public.platform_public_visit_days where visit_day between from_day and through_day),
    'visitor_data_from',(select min(visit_day) from public.platform_public_visit_days)
  );
end;
$$;
revoke all on function public.platform_registration_metrics(date,date) from public,anon,authenticated;
grant execute on function public.platform_registration_metrics(date,date) to authenticated;
commit;
