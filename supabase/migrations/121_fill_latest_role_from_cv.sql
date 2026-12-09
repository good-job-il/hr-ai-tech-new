begin;

create function public.fill_candidate_latest_role_from_cv(document uuid, title text, duties text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  doc public.candidate_documents;
  card public.candidates;
  actor uuid := auth.uid();
  backfill boolean := coalesce(auth.role()='service_role',false);
begin
  select * into doc from public.candidate_documents where id=document;
  if not found or (actor is null and not backfill) then
    raise exception 'CV_ROLE_ACCESS_REQUIRED' using errcode='42501';
  end if;

  select * into card from public.candidates
  where id=doc.candidate_id and organization_id=doc.organization_id and merged_into is null
  for update;
  if not found or (not backfill and (
    not public.can_attach_candidate_document(doc.organization_id::text,doc.candidate_id)
    or not (card.owner_id=actor or public.org_capability(doc.organization_id,'candidates.all'))
  )) then
    raise exception 'CV_ROLE_ACCESS_REQUIRED' using errcode='42501';
  end if;
  perform 1 from public.candidate_documents
  where id=document and candidate_id=card.id and organization_id=card.organization_id for share;
  if not found then
    raise exception 'CV_ROLE_ACCESS_REQUIRED' using errcode='42501';
  end if;
  if coalesce(length(btrim(title)),0) not between 2 and 120
    or coalesce(length(btrim(duties)),0) not between 1 and 4000 then
    raise exception 'INVALID_CV_ROLE' using errcode='22023';
  end if;
  if btrim(card.latest_role_title)<>'' or btrim(card.latest_role_details)<>'' then
    return false;
  end if;

  update public.candidates set latest_role_title=btrim(title),latest_role_details=btrim(duties)
    where id=card.id;
  insert into public.management_audit(organization_id,actor_id,entity_type,entity_id,action,details)
    values(doc.organization_id,actor,'candidates',card.id,'cv_latest_role_filled',jsonb_build_object('document_id',doc.id,'backfill',backfill));
  return true;
end;
$$;

revoke all on function public.fill_candidate_latest_role_from_cv(uuid,text,text) from public,anon,authenticated;
grant execute on function public.fill_candidate_latest_role_from_cv(uuid,text,text) to authenticated,service_role;
notify pgrst, 'reload schema';

commit;
