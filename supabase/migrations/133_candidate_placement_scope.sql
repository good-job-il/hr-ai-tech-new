begin;

-- The discovery policy governs candidate search. For an already-authorized card
-- the placement check must establish organization ownership without that filter.
create function public.can_place_organization_candidate(candidate uuid, org uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select public.can_read_candidate(candidate)
    and exists (
      select 1 from public.candidates c
      where c.id=candidate and c.organization_id=org
    )
$$;

revoke all on function public.can_place_organization_candidate(uuid,uuid) from public,anon;
grant execute on function public.can_place_organization_candidate(uuid,uuid) to authenticated;

alter policy placement_insert on public.candidate_placements with check (
  created_by=auth.uid()
  and status='submitted'
  and public.owns_job(job_id)
  and exists (
    select 1 from public.jobs j
    where j.id=job_id and j.organization_id=candidate_placements.organization_id and j.status='open'
  )
  and public.can_place_organization_candidate(candidate_id,organization_id)
);

commit;
