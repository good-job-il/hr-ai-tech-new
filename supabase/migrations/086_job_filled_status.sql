begin;

alter table public.jobs add column closure_reason text
  check (closure_reason is null or (closure_reason='filled' and status='closed'));
grant update(closure_reason) on public.jobs to authenticated;

create function public.clear_open_job_closure_reason() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.status='open' then new.closure_reason=null; end if;
  return new;
end;
$$;

create trigger clear_open_job_closure_reason before update of status
on public.jobs for each row execute function public.clear_open_job_closure_reason();

commit;
