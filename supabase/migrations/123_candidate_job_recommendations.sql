begin;

-- Subscription access is written by trusted server operations after verification.
create table public.candidate_match_subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  active_from timestamptz not null,
  active_until timestamptz not null,
  check (active_until > active_from)
);
alter table public.candidate_match_subscriptions enable row level security;
revoke all on public.candidate_match_subscriptions from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.candidate_match_subscriptions to service_role;

create function public.my_candidate_match_access()
returns timestamptz
language sql stable security definer set search_path = '' as $$
  select s.active_until
  from public.candidate_match_subscriptions s
  join auth.users u on u.id = s.user_id
  where s.user_id = auth.uid()
    and u.email_confirmed_at is not null and u.deleted_at is null
    and coalesce(u.raw_user_meta_data->>'account_type', 'candidate') = 'candidate'
    and s.active_from <= now() and s.active_until > now();
$$;

create function public.my_candidate_job_recommendations()
returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  valid_until timestamptz := public.my_candidate_match_access();
  profile_ready boolean;
  scores jsonb;
begin
  if valid_until is null then
    return null;
  end if;

  select exists (
    select 1 from public.candidate_profiles p
    join public.job_skill_lexicon() l on p.skills ~* l.pattern
    where p.user_id = auth.uid()
  ) into profile_ready;

  select coalesce(jsonb_agg(to_jsonb(m) order by m.percentage desc, m.external, m.id), '[]'::jsonb)
  into scores
  from public.my_job_skill_matches() m
  join public.public_job_catalog j on j.id = m.id and j.external = m.external
  where profile_ready;

  return jsonb_build_object('valid_until', valid_until, 'profile_ready', profile_ready, 'scores', scores);
end;
$$;

revoke all on function public.my_candidate_match_access(), public.my_candidate_job_recommendations() from public, anon;
grant execute on function public.my_candidate_match_access(), public.my_candidate_job_recommendations() to authenticated;

commit;
