begin;

-- An attachment targets an exact card. Candidate discovery rules must still
-- protect direct table reads, including reads from a different organization.
create function public.can_attach_candidate_document(org text, candidate uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.candidates c
    where c.id = candidate and c.organization_id::text = org
      and public.org_capability(c.organization_id, 'candidates.write')
      and public.can_read_candidate(c.id)
  );
$$;

revoke all on function public.can_attach_candidate_document(text,uuid) from public, anon, authenticated;
grant execute on function public.can_attach_candidate_document(text,uuid) to authenticated;

alter policy candidate_document_insert on public.candidate_documents with check (
  uploaded_by = auth.uid()
  and public.can_attach_candidate_document(organization_id::text, candidate_id)
  and split_part(object_path,'/',1) = organization_id::text
  and split_part(object_path,'/',2) = candidate_id::text
  and object_path ~ '\.(pdf|docx|txt)$'
);

alter policy org_document_upload on storage.objects with check (
  bucket_id = 'organization-cvs'
  and name ~ '\.(pdf|docx|txt)$'
  and case
    when split_part(name,'/',2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then public.can_attach_candidate_document(split_part(name,'/',1), split_part(name,'/',2)::uuid)
    else false
  end
);

commit;
