begin;

-- A previously authorized card still has an exact-ID route. It has no listing,
-- search or arbitrary filters and keeps the current organization policy.
create function public.read_organization_candidate(candidate uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select to_jsonb(c)
    from public.candidates as c
    where c.id=candidate and public.can_read_candidate(c.id)
$$;
revoke all on function public.read_organization_candidate(uuid) from public,anon;
grant execute on function public.read_organization_candidate(uuid) to authenticated;

commit;
