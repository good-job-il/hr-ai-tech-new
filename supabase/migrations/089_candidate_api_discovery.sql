begin;

-- Apply the same discovery boundary to every API projection of the table.
-- A placement's original recruiting team keeps access to its linked candidate
-- for follow-up. SQL maintenance sessions have no HTTP request context.
create policy candidate_api_discovery on public.candidates as restrictive
  for select to authenticated using (
    (
      nullif(current_setting('request.path',true),'') is null
      and nullif(current_setting('request.jwt.claims',true),'') is null
    )
    or (select public.is_platform_admin())
    or id in (select public.consented_candidate_ids(null))
    or (
      current_setting('request.path',true) in ('/candidate_placements','candidate_placements')
      and id in (select p.candidate_id from public.candidate_placements as p)
    )
  );

commit;
