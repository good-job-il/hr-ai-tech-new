begin;

-- Expose only the coordinator's staff display name for this authorized card.
create or replace function public.read_organization_candidate(candidate uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select to_jsonb(c) || jsonb_build_object('coordinator_name',
    case when public.is_member(c.organization_id) then
      coalesce(nullif(btrim(a.full_name),''),nullif(btrim(p.full_name),''))
    end)
  from public.candidates c
  left join public.memberships m on m.organization_id=c.organization_id
    and m.user_id=c.owner_id and m.status='active'
  left join public.account_settings a on a.user_id=m.user_id
  left join public.candidate_profiles p on p.user_id=m.user_id
  where c.id=candidate and public.can_read_candidate(c.id)
$$;

notify pgrst,'reload schema';
commit;
