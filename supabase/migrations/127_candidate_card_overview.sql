begin;

create function public.candidate_card_overview(org uuid, candidate uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not public.is_member(org) or not public.can_read_candidate(candidate)
    or not exists (select 1 from public.candidates c
      where c.id=candidate and c.organization_id=org and c.merged_into is null) then
    raise exception 'NOT_PERMITTED' using errcode='42501';
  end if;

  return (
    with placements as materialized (
      select p.id,p.job_id,p.status,j.title,coalesce(cl.name,'') as client
      from public.candidate_placements p
      join public.jobs j on j.id=p.job_id and j.organization_id=org
      left join public.agency_clients cl on cl.id=j.client_id and cl.organization_id=org
      where p.organization_id=org and p.candidate_id=candidate and public.can_manage_placement(p.id)
    ), referrals as (
      select s.id, 'native' as source,s.sent_at as occurred_at,p.title as job,p.client,
        p.status as stage,p.id as placement_id,p.job_id,'' as author,'' as body,
        case when f.presentation_id is not null then 'received'
          when pr.id is not null and pr.revoked_at is null then 'pending' end as feedback
      from placements p join public.candidate_submissions s on s.placement_id=p.id
      left join public.client_presentations pr on pr.submission_id=s.id
      left join lateral (select presentation_id from public.client_feedback
        where presentation_id=pr.id limit 1) f on true
      where s.organization_id=org and s.status='sent' and s.sent_at is not null
      union all
      select e.id,'civi',e.occurred_at,e.job_label,e.client_label,null,null,null,e.author_label,e.body,null
      from public.candidate_source_events e
      where e.organization_id=org and e.candidate_id=candidate
        and (e.source_event_key like 'civi-package:referral:%' or lower(e.source_kind) in ('הפניה מ־civi','הפניה מ-civi','referral')
          or (e.source_kind='הפניה למשרה' and e.client_label<>''))
    ), next_action as (
      select p.id as placement_id,p.job_id,p.title as job,f.next_action as title,f.due_date,
        coalesce(nullif(a.full_name,''), nullif(profile.full_name,'')) as coordinator,
        f.coordinator=auth.uid() as assigned_to_me
      from placements p join public.recruitment_followups f on f.placement_id=p.id
      left join public.memberships m on m.organization_id=org and m.user_id=f.coordinator and m.status='active'
      left join public.account_settings a on a.user_id=m.user_id
      left join public.candidate_profiles profile on profile.user_id=m.user_id
      where p.status in ('submitted','reviewing','interview','offer') and btrim(f.next_action)<>''
      order by f.due_date nulls last,p.id
      limit 1
    ), recent as (
      select r.id,r.source,r.kind,r.title,r.occurred_at,r.job_label
      from public.candidate_activity_rows(candidate) r
      order by r.occurred_at desc,r.id desc limit 3
    ), cv as (
      select d.id,d.label from public.candidate_documents d
      where d.organization_id=org and d.candidate_id=candidate
        and lower(d.label) ~ '(קורות[[:space:]]+חיים|קו["״]ח|(^|[^a-z])(cv|r[eé]sum[eé])([^a-z]|$))'
      order by (d.label ~ 'ממותג|[Bb]randed'),d.created_at desc,d.id desc limit 1
    )
    select jsonb_build_object(
      'cv',(select to_jsonb(cv) from cv),
      'referral',(select to_jsonb(r) from (select * from referrals order by occurred_at desc,id desc limit 1) r),
      'next_action',(select to_jsonb(next_action) from next_action),
      'recent',(select coalesce(jsonb_agg(to_jsonb(recent) order by occurred_at desc,id desc),'[]'::jsonb) from recent)
    )
  );
end
$$;

revoke all on function public.candidate_card_overview(uuid,uuid) from public,anon,authenticated;
grant execute on function public.candidate_card_overview(uuid,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
