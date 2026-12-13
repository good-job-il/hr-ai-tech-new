begin;

alter table public.applications add column source_code text
  check (source_code is null or (source_code='whatsapp' and job_id is not null));
create index whatsapp_application_job on public.applications(job_id) where source_code='whatsapp';

create function public.protect_application_source_code() returns trigger
language plpgsql set search_path='' as $$
begin
  if current_user in ('anon','authenticated') and new.source_code is distinct from (case when tg_op='UPDATE' then old.source_code else null end) then
    raise exception 'SYSTEM_MANAGED_APPLICATION_SOURCE' using errcode='42501';
  end if;
  return new;
end;
$$;
create trigger protect_application_source_code before insert or update of source_code on public.applications
  for each row execute function public.protect_application_source_code();

create function public.submit_whatsapp_application(vacancy uuid, contact_email text, cv_base64 text, receipt uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
  result:=public.submit_guest_application(vacancy,false,contact_email,cv_base64,receipt);
  update public.applications set source_code='whatsapp' where id=result and source_code is null;
  return result;
end;
$$;
revoke all on function public.submit_whatsapp_application(uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.submit_whatsapp_application(uuid,text,text,uuid) to anon;

create function public.match_job_board_applications(org uuid)
returns table(application_id uuid,placement_id uuid)
language sql stable security definer set search_path='' as $$
  select a.id,p.id
  from public.jobs j
  join public.applications a on a.job_id=j.id and a.source_code='whatsapp' and a.status<>'withdrawn'
  left join auth.users u on u.id=a.candidate_id and u.email_confirmed_at is not null and u.deleted_at is null
  join public.candidates c on c.organization_id=j.organization_id and c.merged_into is null
    and c.email_key=coalesce(a.guest_email,lower(trim(u.email)))
  join public.candidate_placements p on p.job_id=j.id and p.candidate_id=c.id
    and p.organization_id=j.organization_id and 'jobsai'=any(p.board_sources)
  where j.organization_id=org and public.is_member(org)
    and public.can_manage_application(a.id) and public.can_read_candidate(c.id)
    and (
      lower(trim(u.email))=c.email_key
      or exists (
        select 1 from public.job_board_mail_receipts receipt
        join public.guest_application_files f on f.application_id=a.id
        where receipt.job_id=j.id and receipt.candidate_id=c.id and receipt.source_code='jobsai'
          and receipt.document_sha256=encode(sha256(f.contents),'hex')
      )
    )
  order by a.created_at desc,a.id desc;
$$;
revoke all on function public.match_job_board_applications(uuid) from public,anon;
grant execute on function public.match_job_board_applications(uuid) to authenticated;

commit;
