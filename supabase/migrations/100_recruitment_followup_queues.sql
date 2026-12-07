begin;

create function public.recruitment_followup_queue(org uuid, bucket text, page_index integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  today date := (now() at time zone 'Asia/Jerusalem')::date;
  page_size constant int := 20;
  result jsonb;
begin
  if not public.is_member(org) then
    raise exception 'NOT_PERMITTED' using errcode='42501';
  end if;
  if bucket is null or bucket not in ('summary','today','overdue') or page_index is null or page_index<0 then
    raise exception 'INVALID_FOLLOWUP_QUEUE' using errcode='22023';
  end if;

  with due as materialized (
    select a.id as record_id, false as manual, j.id as job_id, j.title as job_title,
           coalesce(nullif(btrim(p.full_name),''),a.guest_email) as candidate_name,
           f.next_action, f.due_date
    from public.jobs j
    join public.applications a on a.job_id=j.id
    join public.recruitment_followups f on f.application_id=a.id
    left join public.candidate_profiles p on p.user_id=a.candidate_id
    where j.organization_id=org and a.status<>'withdrawn'
      and f.due_date<=today and btrim(f.next_action)<>''
      and public.can_manage_application(a.id)
    union all
    select p.id, true, j.id, j.title, c.full_name, f.next_action, f.due_date
    from public.candidate_placements p
    join public.jobs j on j.id=p.job_id and j.organization_id=p.organization_id
    join public.candidates c on c.id=p.candidate_id and c.organization_id=p.organization_id
    join public.recruitment_followups f on f.placement_id=p.id
    where p.organization_id=org and p.status<>'withdrawn'
      and f.due_date<=today and btrim(f.next_action)<>''
      and public.can_manage_placement(p.id)
  ), counts as (
    select count(*) filter(where due_date=today) as today_count,
           count(*) filter(where due_date<today) as overdue_count
    from due
  ), bounds as (
    select today_count,overdue_count,least(page_index::bigint,greatest(
      ((case bucket when 'today' then today_count when 'overdue' then overdue_count else 0 end)-1)/page_size,0
    )) as page from counts
  ), items as (
    select * from due
    where (bucket='today' and due_date=today) or (bucket='overdue' and due_date<today)
    order by due_date,manual,record_id
    limit page_size offset (select page*page_size from bounds)
  )
  select jsonb_build_object('today',b.today_count,'overdue',b.overdue_count,'page',b.page,
    'items',coalesce((select jsonb_agg(to_jsonb(i) order by i.due_date,i.manual,i.record_id) from items i),'[]'::jsonb))
  into result from bounds b;
  return result;
end
$$;

revoke all on function public.recruitment_followup_queue(uuid,text,integer) from public,anon,authenticated;
grant execute on function public.recruitment_followup_queue(uuid,text,integer) to authenticated;
notify pgrst,'reload schema';
commit;
