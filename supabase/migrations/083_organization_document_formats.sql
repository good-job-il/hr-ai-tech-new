begin;

update storage.buckets
set allowed_mime_types=array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','text/plain']
where id='organization-cvs' and not public;

alter policy candidate_document_insert on public.candidate_documents with check (
  uploaded_by=auth.uid()
  and public.org_capability(organization_id,'candidates.write')
  and public.can_read_candidate(candidate_id)
  and exists(select 1 from public.candidates c where c.id=candidate_id and c.organization_id=candidate_documents.organization_id)
  and split_part(object_path,'/',1)=organization_id::text
  and split_part(object_path,'/',2)=candidate_id::text
  and object_path ~ '\.(pdf|docx|txt)$'
);

alter policy org_document_upload on storage.objects with check (
  bucket_id='organization-cvs'
  and exists(select 1 from public.candidates c
    where c.id::text=split_part(name,'/',2) and c.organization_id::text=split_part(name,'/',1)
    and public.can_read_candidate(c.id) and public.org_capability(c.organization_id,'candidates.write'))
  and name ~ '\.(pdf|docx|txt)$'
);

commit;
