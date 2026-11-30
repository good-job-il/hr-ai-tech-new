begin;

-- Apply separately after authorized users can open PDFs through /api/cv.
-- Metadata listing continues through the existing organization and owner RLS.
create policy cv_server_delivery_only on storage.objects as restrictive for select to authenticated
using(bucket_id not in ('organization-cvs','candidate-cvs')
 or storage.allow_any_operation(array['object.list','object.list_v2']));

commit;
