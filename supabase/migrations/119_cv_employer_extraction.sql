begin;

-- Document-derived employer names stay separate from manually edited fields
-- and from the professional details used for cross-organization matching.
alter table public.candidates add column cv_employers text[] not null default '{}'
  check (cardinality(cv_employers)<=100);

create function public.add_cv_employers(document uuid, names text[])
returns integer language plpgsql security definer set search_path='' as $$
declare
  doc public.candidate_documents;
  card public.candidates;
  known text[];
  added text[] := '{}';
  value text;
  key text;
begin
  select * into doc from public.candidate_documents where id=document;
  if not found or auth.uid() is null then
    raise exception 'CV_EMPLOYER_ACCESS_REQUIRED' using errcode='42501';
  end if;
  select * into card from public.candidates
  where id=doc.candidate_id and organization_id=doc.organization_id and merged_into is null
  for update;
  if not found or not public.can_attach_candidate_document(doc.organization_id::text,doc.candidate_id)
    or not public.org_capability(doc.organization_id,'cv.download')
    or not (card.owner_id=auth.uid() or public.org_capability(doc.organization_id,'candidates.all')) then
    raise exception 'CV_EMPLOYER_ACCESS_REQUIRED' using errcode='42501';
  end if;
  if coalesce(cardinality(names),0) not between 1 and 30 or octet_length(names::text)>15000 then
    raise exception 'INVALID_CV_EMPLOYERS' using errcode='22023';
  end if;

  select coalesce(array_agg(regexp_replace(lower(part),'[^[:alnum:]]+','','g')),'{}')
  into known from unnest(array[card.current_company,card.previous_companies] || card.cv_employers) item
  cross join lateral regexp_split_to_table(item,'[[:cntrl:],;|()]+') part;

  foreach value in array names loop
    value:=btrim(value);
    if value is null or length(value) not between 2 and 120 or value !~ '[[:alpha:]]'
      or value ~ '[@:/;|[:cntrl:]]|[[:digit:]][[:space:]-]*[[:digit:]][[:space:]-]*[[:digit:]][[:space:]-]*[[:digit:]]' then
      raise exception 'INVALID_CV_EMPLOYER' using errcode='22023';
    end if;
    key:=regexp_replace(lower(value),'[^[:alnum:]]+','','g');
    if not key=any(known) then
      known:=array_append(known,key);
      added:=array_append(added,value);
    end if;
  end loop;

  if cardinality(added)>0 then
    update public.candidates set cv_employers=cv_employers || added where id=card.id;
    insert into public.management_audit(organization_id,actor_id,entity_type,entity_id,action,details)
      values(doc.organization_id,auth.uid(),'candidates',card.id,'cv_employers_added',jsonb_build_object('count',cardinality(added)));
  end if;
  return cardinality(added);
end;
$$;

revoke all on function public.add_cv_employers(uuid,text[]) from public,anon,authenticated;
grant execute on function public.add_cv_employers(uuid,text[]) to authenticated;

do $migration$
declare target regprocedure; definition text;
  anchor text := $match$when 'previous' then c.previous_companies else concat_ws(' ',c.current_company,c.previous_companies) end$match$;
  extension text := $match$when 'previous' then concat_ws(' ',c.previous_companies,array_to_string(c.cv_employers,' ')) else concat_ws(' ',c.current_company,c.previous_companies,array_to_string(c.cv_employers,' ')) end$match$;
begin
  foreach target in array array[
    'public.search_candidate_pool(uuid,jsonb,integer)'::regprocedure,
    'public.search_good_job_workspace_pool(uuid,jsonb,integer)'::regprocedure
  ] loop
    definition:=pg_get_functiondef(target);
    if length(definition)-length(replace(definition,anchor,''))<>length(anchor) then
      raise exception 'Unexpected employer search definition: %',target;
    end if;
    execute replace(definition,anchor,extension);
  end loop;
end;
$migration$;

commit;
