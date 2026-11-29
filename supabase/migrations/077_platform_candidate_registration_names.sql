begin;

create function public.platform_candidate_registration_names(registration_day date, page_offset integer default 0)
returns table (display_name text, email_verified boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Not permitted' using errcode='42501';
  end if;

  return query
  select case when strpos(n.display_name,'@')=0 then left(n.display_name,160) else '' end,
    u.email_confirmed_at is not null
  from auth.users u
  left join public.candidate_profiles p on p.user_id=u.id
  left join public.account_settings s on s.user_id=u.id
  cross join lateral (
    select coalesce(nullif(trim(p.full_name),''),nullif(trim(s.full_name),''),nullif(trim(u.raw_user_meta_data->>'full_name'),''),'')
  ) as n(display_name)
  where u.raw_user_meta_data->>'account_type'='candidate'
    and (u.created_at at time zone 'Asia/Jerusalem')::date is not distinct from registration_day
  order by u.created_at desc nulls last,u.id desc
  limit 51 offset greatest(0,coalesce(page_offset,0));
end $$;

revoke all on function public.platform_candidate_registration_names(date,integer) from public,anon;
grant execute on function public.platform_candidate_registration_names(date,integer) to authenticated;

commit;
