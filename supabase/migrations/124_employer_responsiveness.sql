begin;

create index application_messages_application_created_idx
  on public.application_messages (application_id, created_at);

create function public.employer_responsiveness(vacancy uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  viewer uuid := auth.uid();
  valid_until timestamptz := public.my_candidate_match_access();
  employer uuid;
  sample_size bigint;
  answered bigint;
  median_seconds double precision;
begin
  if valid_until is null or public.is_platform_admin() or exists (
    select 1 from public.memberships m where m.user_id = viewer and m.status = 'active'
  ) or exists (
    select 1 from public.client_portal_members m where m.user_id = viewer and m.active
  ) then
    return null;
  end if;

  -- Only identify employers through a job visible in the public catalog.
  select organization_id into employer from public.public_job_catalog
  where id = vacancy and not external;
  if employer is null then
    return null;
  end if;

  with samples as (
    select extract(epoch from first_reply.created_at - a.created_at) as response_seconds
    from public.jobs j
    join public.applications a on a.job_id = j.id
    left join lateral (
      select message.created_at
      from public.application_messages message
      join public.memberships team on team.user_id = message.author_id
        and team.organization_id = employer
      where message.application_id = a.id
        and message.author_id <> a.candidate_id
        and message.created_at between a.created_at and now()
      order by message.created_at
      limit 1
    ) first_reply on true
    where j.organization_id = employer and j.is_public
      and a.candidate_id is not null and not a.is_test
      and a.created_at between now() - interval '90 days' and now()
  )
  select count(*), count(response_seconds),
    percentile_cont(0.5) within group (order by response_seconds::double precision)
  into sample_size, answered, median_seconds
  from samples;

  if sample_size < 10 then
    return jsonb_build_object('valid_until', valid_until, 'status', 'insufficient_data');
  end if;
  return jsonb_build_object(
    'valid_until', valid_until,
    'status', 'ready',
    'sample_size', sample_size,
    'response_rate', round(answered * 100.0 / sample_size)::integer,
    'median_response_seconds', round(median_seconds)
  );
end;
$$;

revoke all on function public.employer_responsiveness(uuid) from public, anon, authenticated;
grant execute on function public.employer_responsiveness(uuid) to authenticated;

commit;
