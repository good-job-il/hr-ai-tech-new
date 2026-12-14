begin;

create function public.recruitment_followup_queue(org uuid, bucket text, page_index integer, personal boolean)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  today date := (now() at time zone 'Asia/Jerusalem')::date;
  page_size constant int := 20;
  result jsonb;
begin
  if not public.is_member(org) then
    raise exception 'NOT_PERMITTED' using errcode='42501';
  end if;
  if bucket is null or bucket not in ('summary','priority','today','overdue','missing','task_reminders','waiting_feedback')
     or personal is null or page_index is null or page_index<0 then
    raise exception 'INVALID_FOLLOWUP_QUEUE' using errcode='22023';
  end if;

  with followups as (
    select a.id as record_id, false as manual, j.id as job_id, j.title as job_title,
           coalesce(nullif(btrim(p.full_name),''),a.guest_email) as candidate_name,
           f.next_action, f.due_date
    from public.jobs j
    join public.applications a on a.job_id=j.id
    left join public.recruitment_followups f on f.application_id=a.id
    left join public.candidate_profiles p on p.user_id=a.candidate_id
    where j.organization_id=org and (
      (a.status<>'withdrawn' and f.due_date<=today and btrim(f.next_action)<>'')
      or (j.status='open' and a.status in ('submitted','reviewing','interview','offer')
          and coalesce(btrim(f.next_action),'')='')
    ) and public.can_manage_application(a.id) and (not personal or coalesce(a.handler_id,f.coordinator)=auth.uid())
    union all
    select p.id, true, j.id, j.title, c.full_name, f.next_action, f.due_date
    from public.candidate_placements p
    join public.jobs j on j.id=p.job_id and j.organization_id=p.organization_id
    join public.candidates c on c.id=p.candidate_id and c.organization_id=p.organization_id
    left join public.recruitment_followups f on f.placement_id=p.id
    where p.organization_id=org and (
      (p.status<>'withdrawn' and f.due_date<=today and btrim(f.next_action)<>'')
      or (j.status='open' and p.status in ('submitted','reviewing','interview','offer')
          and coalesce(btrim(f.next_action),'')='')
    ) and public.can_manage_placement(p.id) and (not personal or coalesce(f.coordinator,p.created_by)=auth.uid())
  ), queue as materialized (
    select case when coalesce(btrim(next_action),'')='' then 'missing'
                when due_date=today then 'today' else 'overdue' end as queue_name,
           record_id,manual,job_id,job_title,candidate_name,next_action,due_date,
           null::text as task_title,null::timestamptz as shared_at
    from followups
    union all
    select 'task_reminders',t.id,false,null,null,null,null,t.due_date,t.title,null
    from public.recruitment_tasks t
    where t.organization_id=org and not t.done and t.due_date<=today
      and public.can_read_task(t.organization_id,t.created_by,t.assigned_to)
      and (not personal or coalesce(t.assigned_to,t.created_by)=auth.uid())
    union all
    select 'waiting_feedback',p.id,true,j.id,j.title,c.full_name,null,null,null,s.shared_at
    from public.client_presentations s
    join public.candidate_placements p on p.id=s.placement_id and p.organization_id=org
    join public.agency_clients cl on cl.id=s.client_id and cl.organization_id=org and cl.active
    join public.jobs j on j.id=p.job_id and j.organization_id=org and j.status='open'
    join public.candidates c on c.id=p.candidate_id and c.organization_id=org
    left join public.recruitment_followups rf on rf.placement_id=p.id
    where s.revoked_at is null and p.status in ('submitted','reviewing','interview','offer')
      and public.can_manage_placement(p.id)
      and (not personal or coalesce(rf.coordinator,s.shared_by)=auth.uid())
      and not exists (
        select 1 from public.client_feedback f
        where f.presentation_id=s.id and f.privacy_version=s.privacy_version
      )
  ), totals as (
    select count(*) filter(where queue_name='today') as today_count,
           count(*) filter(where queue_name='overdue') as overdue_count,
           count(*) filter(where queue_name='missing') as missing_count,
           count(*) filter(where queue_name='task_reminders') as task_count,
           count(*) filter(where queue_name='waiting_feedback') as feedback_count,
           count(*) filter(where queue_name=bucket or bucket='priority' and queue_name in ('overdue','today','missing','waiting_feedback')) as selected_count
    from queue
  ), bounds as (
    select *,least(page_index::bigint,greatest((selected_count-1)/page_size,0)) as page from totals
  ), items as (
    select *,case queue_name when 'overdue' then 1 when 'today' then 2 when 'missing' then 3 else 4 end as urgency
    from queue where queue_name=bucket or bucket='priority' and queue_name in ('overdue','today','missing','waiting_feedback')
    order by urgency,due_date,shared_at,manual,record_id
    limit page_size offset (select page*page_size from bounds)
  )
  select jsonb_build_object('today',b.today_count,'overdue',b.overdue_count,
    'missing',b.missing_count,'task_reminders',b.task_count,'waiting_feedback',b.feedback_count,'page',b.page,
    'items',coalesce((select jsonb_agg(to_jsonb(i)-'urgency' order by i.urgency,i.due_date,i.shared_at,i.manual,i.record_id) from items i),'[]'::jsonb))
  into result from bounds b;
  return result;
end
$$;

revoke all on function public.recruitment_followup_queue(uuid,text,integer,boolean) from public,anon,authenticated;
grant execute on function public.recruitment_followup_queue(uuid,text,integer,boolean) to authenticated;

notify pgrst,'reload schema';
commit;
