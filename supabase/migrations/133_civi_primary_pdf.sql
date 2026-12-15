begin;

-- A PDF-only package retains the source file. Other primary formats still include
-- the separately generated Word copy. Preserve all existing import guards.
do $$
declare
  definition text := pg_get_functiondef(
    'public.finish_civi_candidate_import(uuid,uuid,text,text,text,text,text,text,uuid,uuid,jsonb,jsonb)'::regprocedure
  );
  previous_rule text := 'jsonb_array_length(document_rows) not between 2 and 16';
  pdf_rule text := $rule$jsonb_array_length(document_rows) not between 1 and 16
    or (jsonb_array_length(document_rows) = 1
      and coalesce(document_rows->0->>'path','') !~ '[.]pdf$')$rule$;
begin
  if length(definition)-length(replace(definition,previous_rule,'')) <> length(previous_rule) then
    raise exception 'Unexpected Civi document-count rule';
  end if;
  execute replace(definition,previous_rule,pdf_rule);
end;
$$;

commit;
