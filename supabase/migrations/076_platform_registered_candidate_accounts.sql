begin;

create function public.platform_registered_candidate_accounts(page_offset integer default 0)
returns table (registration_date date, verified_count bigint, pending_count bigint)
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Not permitted' using errcode='42501';
  end if;

  return query
  select (u.created_at at time zone 'Asia/Jerusalem')::date,
    count(*) filter (where u.email_confirmed_at is not null),
    count(*) filter (where u.email_confirmed_at is null)
  from auth.users u
  -- Match the registered_candidate_accounts field in candidate_population().
  where u.raw_user_meta_data->>'account_type'='candidate'
  group by 1
  order by 1 desc nulls last
  limit 51 offset greatest(0,coalesce(page_offset,0));
end $$;

revoke all on function public.platform_registered_candidate_accounts(integer) from public,anon;
grant execute on function public.platform_registered_candidate_accounts(integer) to authenticated;

commit;
