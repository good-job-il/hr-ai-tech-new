begin;

create table public.job_candidate_shortlist (
  job_id uuid not null references public.jobs on delete cascade,
  candidate_id uuid not null references public.candidates on delete cascade,
  added_by uuid not null default auth.uid() references auth.users,
  added_at timestamptz not null default now(),
  review_requested boolean not null default false,
  review_note text not null default '' check(length(review_note)<=2000),
  primary key(job_id,candidate_id)
);
alter table public.job_candidate_shortlist enable row level security;
revoke all on public.job_candidate_shortlist from public,anon,authenticated;
grant select,delete on public.job_candidate_shortlist to authenticated;
grant insert(job_id,candidate_id) on public.job_candidate_shortlist to authenticated;
grant update(review_requested) on public.job_candidate_shortlist to authenticated;
create policy job_shortlist_read on public.job_candidate_shortlist for select to authenticated
using (exists (
  select from public.jobs j join public.candidates c on c.organization_id=j.organization_id
  where j.id=job_id and c.id=candidate_id and public.is_member(j.organization_id)
));
create policy job_shortlist_insert on public.job_candidate_shortlist for insert to authenticated
with check (added_by=auth.uid() and exists (
  select from public.jobs j join public.candidates c on c.organization_id=j.organization_id
  where j.id=job_id and c.id=candidate_id and public.org_capability(j.organization_id,'candidates.write')
));
create policy job_shortlist_edit on public.job_candidate_shortlist for update to authenticated
using (exists (
  select from public.jobs j join public.candidates c on c.organization_id=j.organization_id
  where j.id=job_id and c.id=candidate_id and public.org_capability(j.organization_id,'candidates.write')
))
with check (exists (
  select from public.jobs j join public.candidates c on c.organization_id=j.organization_id
  where j.id=job_id and c.id=candidate_id and public.org_capability(j.organization_id,'candidates.write')
));
create policy job_shortlist_remove on public.job_candidate_shortlist for delete to authenticated
using (exists (
  select from public.jobs j join public.candidates c on c.organization_id=j.organization_id
  where j.id=job_id and c.id=candidate_id and public.org_capability(j.organization_id,'candidates.write')
));

create function public.record_shortlist_review(job uuid, candidate uuid, note text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if nullif(btrim(note),'') is null or length(note)>2000 then raise exception 'Review note required'; end if;
  update public.job_candidate_shortlist s set review_requested=false, review_note=btrim(note)
  where s.job_id=job and s.candidate_id=candidate and s.review_requested
    and public.can_read_candidate(candidate)
    and exists(select from public.jobs j join public.candidates c on c.organization_id=j.organization_id
               where j.id=job and c.id=candidate and public.org_capability(j.organization_id,'jobs.manage'));
  if not found then raise exception 'Review unavailable'; end if;
end
$$;
revoke all on function public.record_shortlist_review(uuid,uuid,text) from public,anon;
grant execute on function public.record_shortlist_review(uuid,uuid,text) to authenticated;

alter table public.candidate_saved_filters add column checked_at timestamptz;
alter table public.candidate_saved_filters add column job_id uuid references public.jobs on delete set null;
alter table public.candidate_saved_filters add column watched boolean not null default false;
drop policy candidate_filter_own on public.candidate_saved_filters;
create policy candidate_filter_own on public.candidate_saved_filters for all to authenticated
using (user_id=auth.uid() and public.is_member(organization_id))
with check (user_id=auth.uid() and public.is_member(organization_id) and
  (job_id is null or exists(select from public.jobs j where j.id=job_id and j.organization_id=candidate_saved_filters.organization_id)));

create function public.recruiter_saved_search_activity(saved uuid, seen_through timestamptz default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare search public.candidate_saved_filters; stamp timestamptz:=statement_timestamp(); result jsonb;
begin
  select * into search from public.candidate_saved_filters f
  where f.id=saved and f.user_id=auth.uid();
  if not found then raise exception 'Search unavailable'; end if;
  if seen_through is not null then
    update public.candidate_saved_filters set checked_at=greatest(checked_at,least(seen_through,stamp))
    where id=saved and user_id=auth.uid();
    return jsonb_build_object('count',0);
  end if;
  result:=public.search_candidate_pool(search.organization_id,search.filters||
    jsonb_build_object('created_after',coalesce(search.checked_at,search.created_at),'created_through',stamp),0);
  return jsonb_build_object('count',result->'count','after',coalesce(search.checked_at,search.created_at),'through',stamp);
end
$$;
revoke all on function public.recruiter_saved_search_activity(uuid,timestamptz) from public,anon;
grant execute on function public.recruiter_saved_search_activity(uuid,timestamptz) to authenticated;

do $migration$
declare
  definition text:=pg_get_functiondef('public.search_candidate_pool(uuid,jsonb,integer)'::regprocedure);
  anchor constant text:='and (nullif($2->>''experience_max'','''') is null';
begin
  if strpos(definition,anchor)=0 then raise exception 'Candidate pool routine has changed'; end if;
  execute replace(definition,anchor,$sql$and (nullif($2->>'created_after','') is null or c.created_at>($2->>'created_after')::timestamptz)
    and (nullif($2->>'created_through','') is null or c.created_at<=($2->>'created_through')::timestamptz)
    and (nullif($2->>'shortlist_job','') is null or exists (
      select from public.job_candidate_shortlist s where s.candidate_id=c.id and s.job_id=($2->>'shortlist_job')::uuid
    ))
    and (nullif($2->>'unassigned_job','') is null or not exists (
      select from public.candidate_placements p where p.candidate_id=c.id and p.job_id=($2->>'unassigned_job')::uuid
    ))
    $sql$||anchor);
end
$migration$;

commit;
