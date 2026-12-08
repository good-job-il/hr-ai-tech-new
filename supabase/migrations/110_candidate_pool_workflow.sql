begin;

-- Extend the two existing searches without changing either discovery predicate.
do $$
declare target regprocedure; definition text; anchor text;
begin
  foreach target in array array[
    'public.search_candidate_pool(uuid,jsonb,integer)'::regprocedure,
    'public.search_good_job_workspace_pool(uuid,jsonb,integer)'::regprocedure
  ] loop
    definition:=pg_get_functiondef(target);
    foreach anchor in array array['limit 25 offset $3*25','and (coalesce($2->>''status'','''')=''''',
      'when ''updated_at'' then ''updated_at'''] loop
      if length(definition)-length(replace(definition,anchor,''))<>length(anchor) then
        raise exception 'Unexpected pool search definition: %, %',target,anchor;
      end if;
    end loop;
    definition:=replace(definition,'limit 25 offset $3*25',
      'limit (case when $2->>''count_only''=''true'' then 0 when $2->>''page_size''=''20'' then 20 when $2->>''page_size''=''50'' then 50 else 25 end)
       offset $3::bigint*(case $2->>''page_size'' when ''20'' then 20 when ''50'' then 50 else 25 end)');
    definition:=replace(definition,'when ''updated_at'' then ''updated_at''',
      $sort$when 'updated_at' then 'updated_at'
        when 'source_updated_at' then 'source_updated_at'
        when 'salary' then 'salary_min'
        when 'relevance' then $rank$
           case when nullif(trim($2->>'job_title'),'') is null then 0
             when strpos(lower(c.headline),lower(trim($2->>'job_title')))>0
               or strpos(lower(c.previous_roles),lower(trim($2->>'job_title')))>0 then 2
             when exists(select 1 from public.candidate_interests i join public.career_roles r on r.id=i.role_id
                 where i.candidate_id=c.id and i.active and strpos(lower(r.name),lower(trim($2->>'job_title')))>0) then 1
             else 0 end
        $rank$ $sort$);
    definition:=replace(definition,$old$and (coalesce($2->>'status','')=''$old$,
      $filters$and (nullif($2->>'source_updated_since','') is null or c.source_updated_at>=($2->>'source_updated_since')::date)
      and (nullif($2->>'source_updated_until','') is null or c.source_updated_at<=($2->>'source_updated_until')::date)
      and (nullif($2->>'created_after','') is null or c.created_at>($2->>'created_after')::timestamptz)
      and (nullif(trim($2->>'job_title'),'') is null
        or strpos(lower(c.headline),lower(trim($2->>'job_title')))>0
        or strpos(lower(c.previous_roles),lower(trim($2->>'job_title')))>0
        or exists(select 1 from public.candidate_interests i join public.career_roles r on r.id=i.role_id
          where i.candidate_id=c.id and i.active and strpos(lower(r.name),lower(trim($2->>'job_title')))>0))
      and (coalesce($2->>'status','')=''$filters$);
    execute definition;
  end loop;
end
$$;

alter table public.candidate_saved_filters
  add column last_checked_at timestamptz not null default now(),
  add column notify_new boolean not null default false;

create table public.candidate_shortlist_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  candidate_id uuid not null references public.candidates on delete cascade,
  job_id uuid references public.jobs on delete cascade,
  created_at timestamptz not null default now(),
  unique nulls not distinct (organization_id,user_id,candidate_id,job_id)
);
alter table public.candidate_shortlist_items enable row level security;
create policy shortlist_read on public.candidate_shortlist_items for select to authenticated using (
  user_id=auth.uid() and public.is_member(organization_id) and public.can_read_candidate(candidate_id));
create policy shortlist_remove on public.candidate_shortlist_items for delete to authenticated using (
  user_id=auth.uid() and public.is_member(organization_id));
create policy shortlist_add on public.candidate_shortlist_items for insert to authenticated with check (
  user_id=auth.uid() and public.is_member(organization_id) and public.can_read_candidate(candidate_id)
  and (public.read_organization_candidate(candidate_id)->>'organization_id')=organization_id::text
  and (job_id is null or exists(select 1 from public.jobs j where j.id=job_id and j.organization_id=candidate_shortlist_items.organization_id)));
revoke all on public.candidate_shortlist_items from public,anon,authenticated;
grant select,insert,delete on public.candidate_shortlist_items to authenticated;

-- Store references separately from the task so a generic task never leaks a
-- candidate name or note. Both parties must retain access to see the review.
create table public.candidate_staff_reviews (
  task_id uuid primary key references public.recruitment_tasks on delete cascade,
  organization_id uuid not null references public.organizations on delete cascade,
  candidate_id uuid not null references public.candidates on delete cascade,
  job_id uuid not null references public.jobs on delete cascade,
  requester uuid not null references auth.users,
  reviewer uuid not null references auth.users,
  request_note text not null check(length(request_note)<=1000),
  feedback text check(length(trim(feedback)) between 1 and 4000),
  created_at timestamptz not null default now(),
  responded_at timestamptz
);
create index candidate_staff_reviews_participants on public.candidate_staff_reviews (organization_id,reviewer,requester,created_at desc);
alter table public.candidate_staff_reviews enable row level security;
create policy staff_review_read on public.candidate_staff_reviews for select to authenticated using (
  auth.uid() in (requester,reviewer) and public.is_member(organization_id) and public.can_read_candidate(candidate_id));
revoke all on public.candidate_staff_reviews from public,anon,authenticated;
grant select on public.candidate_staff_reviews to authenticated;

create function public.request_candidate_staff_review(candidate uuid, job uuid, reviewer uuid, note text)
returns uuid language plpgsql security definer set search_path='' as $$
declare record public.candidates; task uuid;
begin
  select * into record from public.candidates where id=$1;
  if record.id is null or not public.can_read_candidate(record.id)
    or not public.org_capability(record.organization_id,'candidates.write')
    or not (public.org_capability(record.organization_id,'candidates.all') or
      (public.org_capability(record.organization_id,'candidates.team') and public.manages_member(record.organization_id,$3)))
    or $3=auth.uid()
    or not exists(select 1 from public.jobs j where j.id=$2 and j.organization_id=record.organization_id)
    or not exists(select 1 from public.memberships m where m.organization_id=record.organization_id and m.user_id=$3
      and m.status='active' and public.normalized_role(record.organization_id,m.role) in
        ('org_admin','recruitment_manager','hr_manager','team_lead','recruitment_coordinator','internal_coordinator')
      and (record.visibility='shared' or record.owner_id=$3 or exists(
        select 1 from public.candidate_access a where a.candidate_id=record.id and a.user_id=$3)))
  then raise exception 'NOT_PERMITTED'; end if;
  if length(coalesce($4,''))>1000 then raise exception 'INVALID_NOTE'; end if;
  perform pg_advisory_xact_lock(hashtextextended($1::text||$2::text||$3::text||auth.uid()::text,0));
  select r.task_id into task from public.candidate_staff_reviews r
    where r.candidate_id=$1 and r.job_id=$2 and r.reviewer=$3 and r.requester=auth.uid() and r.responded_at is null;
  if task is not null then return task; end if;
  insert into public.recruitment_tasks(organization_id,created_by,assigned_to,title,due_date)
    values(record.organization_id,auth.uid(),$3,'Candidate review / בדיקת מועמד',(now() at time zone 'Asia/Jerusalem')::date)
    returning id into task;
  insert into public.candidate_staff_reviews(task_id,organization_id,candidate_id,job_id,requester,reviewer,request_note)
    values(task,record.organization_id,$1,$2,auth.uid(),$3,trim(coalesce($4,'')));
  return task;
end
$$;

create function public.submit_candidate_staff_review(task uuid, feedback text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if coalesce(length(trim($2)),0) not between 1 and 4000 then raise exception 'INVALID_FEEDBACK'; end if;
  update public.candidate_staff_reviews r set feedback=trim($2),responded_at=now()
    where r.task_id=$1 and r.reviewer=auth.uid() and r.responded_at is null
      and public.is_member(r.organization_id) and public.can_read_candidate(r.candidate_id);
  if not found then raise exception 'NOT_PERMITTED'; end if;
  update public.recruitment_tasks t set done=true where t.id=$1;
end
$$;
revoke all on function public.request_candidate_staff_review(uuid,uuid,uuid,text),public.submit_candidate_staff_review(uuid,text) from public,anon,authenticated;
grant execute on function public.request_candidate_staff_review(uuid,uuid,uuid,text),public.submit_candidate_staff_review(uuid,text) to authenticated;
create function public.candidate_pool_note_counts(org uuid,candidates uuid[]) returns jsonb
language sql stable security definer set search_path='' as $body$
  select coalesce(jsonb_object_agg(counts.candidate_id,counts.total),'{}'::jsonb)
  from (
    select n.candidate_id,count(*) as total
    from public.candidate_internal_notes n
    where public.is_member($1) and n.organization_id=$1 and cardinality($2)<=50
      and n.candidate_id=any($2) and public.can_read_candidate(n.candidate_id)
    group by n.candidate_id
  ) counts
$body$;
revoke all on function public.candidate_pool_note_counts(uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.candidate_pool_note_counts(uuid,uuid[]) to authenticated;

create function public.require_staff_review_feedback() returns trigger
language plpgsql security definer set search_path='' as $body$
begin
  if new.done is distinct from old.done and exists(
    select 1 from public.candidate_staff_reviews r where r.task_id=new.id
      and new.done is distinct from (r.responded_at is not null)
  ) then raise exception 'STAFF_REVIEW_FEEDBACK_REQUIRED'; end if;
  return new;
end
$body$;
revoke all on function public.require_staff_review_feedback() from public,anon,authenticated;
create trigger require_staff_review_feedback before update of done on public.recruitment_tasks
for each row execute function public.require_staff_review_feedback();

commit;
