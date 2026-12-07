begin;

-- Free text is matched to the public role dictionary by the caller. Only
-- consented summaries are queried here, with filters applied before limiting.
create function public.filter_candidate_public_summaries(
  role_codes text[], region_code text default null, experience_band text default null
)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'role_code', match.role_code, 'region_code', match.region_code, 'experience_band', match.experience_band
  ) order by match.role_rank, match.region_code, match.experience_band), '[]'::jsonb)
  from (
    select summary.role_code, summary.region_code, summary.experience_band,
      array_position($1, summary.role_code) as role_rank
    from public.candidate_public_summaries summary
    join public.verified_candidate_registrations account on account.id = summary.user_id
    where cardinality($1) between 1 and 128 and summary.role_code = any($1)
      and ($2 is null or summary.region_code = $2)
      and ($3 is null or summary.experience_band = $3)
      and summary.consent_version = '2026-12-07-public-v1'
    order by role_rank, summary.region_code, summary.experience_band
    limit 12
  ) as match;
$$;

revoke all on function public.filter_candidate_public_summaries(text[],text,text) from public, anon, authenticated;
grant execute on function public.filter_candidate_public_summaries(text[],text,text) to anon, authenticated;

commit;
