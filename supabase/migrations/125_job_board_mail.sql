begin;

alter table public.candidate_placements
  add column board_sources text[] not null default '{}'
  check (board_sources <@ array['alljobs','drushim','jobmaster','jobsai']::text[]);

create function public.protect_job_board_sources() returns trigger
language plpgsql set search_path='' as $$
begin
  if current_user in ('anon','authenticated') then
    if (tg_op='INSERT' and new.board_sources<>array[]::text[])
       or (tg_op='UPDATE' and new.board_sources is distinct from old.board_sources) then
      raise exception 'SYSTEM_MANAGED_BOARD_SOURCE' using errcode='42501';
    end if;
  end if;
  return new;
end;
$$;
create trigger protect_job_board_sources before insert or update of board_sources
  on public.candidate_placements for each row execute function public.protect_job_board_sources();

create table public.job_board_mail_receipts (
  delivery uuid primary key,
  job_id uuid not null references public.jobs on delete cascade,
  candidate_id uuid references public.candidates on delete set null,
  source_code text not null,
  document_sha256 text check (document_sha256 ~ '^[a-f0-9]{64}$')
);
alter table public.job_board_mail_receipts enable row level security;
revoke all on public.job_board_mail_receipts from public, anon, authenticated;

create function public.can_copy_job_board_addresses(vacancy uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.jobs j where j.id=vacancy and j.status='open'
    and public.org_capability(j.organization_id,'jobs.manage'))
$$;
revoke all on function public.can_copy_job_board_addresses(uuid) from public, anon;
grant execute on function public.can_copy_job_board_addresses(uuid) to authenticated;

create function public.receive_job_board_mail(vacancy uuid, delivery uuid, board text,
  applicant_email text, applicant_name text, document_path text default null, document_label text default null, document_sha256 text default null)
returns text language plpgsql security definer set search_path='' as $$
declare org uuid; actor uuid; candidate uuid; merged uuid;
begin
  if vacancy is null or delivery is null or board is null
     or board not in ('alljobs','drushim','jobmaster','jobsai')
     or applicant_email is null or length(trim(applicant_email))>254
     or trim(applicant_email) !~ '^[^[:space:]@]+@[^[:space:]@.]+(\.[^[:space:]@.]+)+$'
     or applicant_name is null or length(trim(applicant_name)) not between 1 and 160 then
    return 'invalid';
  end if;

  select j.organization_id into org from public.jobs j where j.id=vacancy and j.status='open' for share;
  if org is null then return 'inactive'; end if;
  select m.user_id into actor from public.memberships m
    where m.organization_id=org and m.status='active' and m.role='org_admin'
    order by m.user_id limit 1 for share;
  if actor is null then return 'inactive'; end if;

  if document_sha256 is not null and (document_path is null or document_sha256 !~ '^[a-f0-9]{64}$') then
    return 'invalid';
  end if;

  if document_path is not null and (
    document_label is null or length(document_label) not between 1 and 240
    or split_part(document_path,'/',1)<>org::text
    or split_part(document_path,'/',2)<>delivery::text
    or not exists(select 1 from storage.objects where bucket_id='organization-cvs' and name=document_path)
  ) then return 'invalid'; end if;

  insert into public.job_board_mail_receipts(delivery,job_id,source_code) values(delivery,vacancy,board)
    on conflict do nothing;
  if not found then return 'replayed'; end if;

  insert into public.candidates(organization_id,owner_id,created_by,full_name,email,visibility)
    values(org,actor,actor,trim(applicant_name),lower(trim(applicant_email)),'shared')
    on conflict (organization_id,email_key) where email_key<>'' do nothing
    returning id into candidate;
  if candidate is null then
    select c.id,c.merged_into into strict candidate,merged from public.candidates c
      where c.organization_id=org and c.email_key=lower(trim(applicant_email)) for update;
    if merged is not null then
      with recursive chain(id,merged_into) as (
        select c.id,c.merged_into from public.candidates c where c.organization_id=org and c.id=candidate
        union
        select c.id,c.merged_into from public.candidates c join chain on chain.merged_into=c.id where c.organization_id=org
      )
      select c.id into strict candidate from public.candidates c join chain on chain.id=c.id
        where c.merged_into is null for update of c;
    end if;
  end if;

  update public.job_board_mail_receipts r
    set candidate_id=candidate, document_sha256=receive_job_board_mail.document_sha256
    where r.delivery=receive_job_board_mail.delivery;

  insert into public.candidate_placements as p(organization_id,candidate_id,job_id,created_by,source,board_sources)
    values(org,candidate,vacancy,actor,board,array[board])
    on conflict(candidate_id,job_id) do update
      set board_sources=array_append(p.board_sources,board)
      where not board=any(p.board_sources);

  if document_path is not null then
    insert into public.candidate_documents(organization_id,candidate_id,object_path,label,uploaded_by)
      values(org,candidate,document_path,document_label,actor);
  end if;
  return 'received';
end;
$$;
revoke all on function public.receive_job_board_mail(uuid,uuid,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.receive_job_board_mail(uuid,uuid,text,text,text,text,text,text) to service_role;
commit;
