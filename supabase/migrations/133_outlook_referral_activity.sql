begin;

-- A delivery references the exact existing client presentation, not an email subject
-- or a candidate's name. The recorded recipient is the address authorized at send time.
create table public.outlook_referral_deliveries (
  id uuid primary key default gen_random_uuid(),
  presentation_id uuid not null references public.client_presentations(id),
  submission_id uuid not null references public.candidate_submissions(id),
  privacy_version integer not null,
  sent_by uuid not null references auth.users(id),
  mailbox text not null check(mailbox=lower(trim(mailbox)) and length(mailbox) between 3 and 254),
  recipient text not null check(recipient=lower(trim(recipient)) and length(recipient) between 3 and 254),
  requested_at timestamptz not null default now(),
  accepted_at timestamptz,
  provider_message_id text check(length(provider_message_id) between 3 and 998),
  unique (id, mailbox),
  unique (mailbox, provider_message_id),
  unique (presentation_id, submission_id, privacy_version, recipient)
);

create table public.outlook_referral_replies (
  id uuid primary key default gen_random_uuid(),
  delivery_id uuid not null,
  mailbox text not null,
  provider_message_id text not null check(length(provider_message_id) between 3 and 998),
  received_at timestamptz not null,
  body text not null check(length(body) between 1 and 12000),
  foreign key (delivery_id, mailbox) references public.outlook_referral_deliveries(id, mailbox),
  unique (mailbox, provider_message_id)
);

alter table public.outlook_referral_deliveries enable row level security;
alter table public.outlook_referral_replies enable row level security;
revoke all on public.outlook_referral_deliveries, public.outlook_referral_replies from public,anon,authenticated;
grant select,insert,update,delete on public.outlook_referral_deliveries to service_role;
grant select,insert on public.outlook_referral_replies to service_role;

alter function public.candidate_activity_rows(uuid) rename to candidate_activity_rows_without_outlook;

create function public.candidate_activity_rows(candidate uuid)
returns table(id text,source text,kind text,title text,occurred_at timestamptz,source_date_text text,
 author_label text,body text,job_key text,job_label text,client_label text,document_id uuid)
language sql stable security definer set search_path='' as $$
  select * from public.candidate_activity_rows_without_outlook(candidate)
  union all
  select 'outlook:'||r.id,'native','outlook_reply','',r.received_at,'',
    cl.name,r.body,j.id::text,j.title,cl.name,null::uuid
  from public.outlook_referral_replies r
  join public.outlook_referral_deliveries d on d.id=r.delivery_id
  join public.client_presentations pr on pr.id=d.presentation_id
  join public.candidate_placements p on p.id=pr.placement_id
  join public.jobs j on j.id=p.job_id
  join public.agency_clients cl on cl.id=pr.client_id and cl.organization_id=p.organization_id
  where p.candidate_id=candidate and public.can_manage_placement(p.id)
    and d.accepted_at is not null and d.provider_message_id is not null
$$;

revoke all on function public.candidate_activity_rows(uuid) from public,anon,authenticated;


-- Expose only the exact reviewed presentation the current sender is allowed to send.

create table public.agency_referral_branding (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  logo_url text not null check(length(logo_url)<=1000 and logo_url ~ '^https://[^[:space:]]+$')
);
alter table public.agency_referral_branding enable row level security;
revoke all on public.agency_referral_branding from public,anon,authenticated;

create function public.agency_referral_settings(org uuid) returns jsonb
language sql stable security definer set search_path='' as $body$
 select jsonb_build_object('logo',coalesce(b.logo_url,''),'can_manage',public.org_capability(o.id,'organization.manage'))
 from public.organizations o left join public.agency_referral_branding b on b.organization_id=o.id
 where o.id=org and o.kind='agency' and public.is_member(o.id)
$body$;
revoke all on function public.agency_referral_settings(uuid) from public,anon;
grant execute on function public.agency_referral_settings(uuid) to authenticated;

create function public.save_agency_referral_logo(org uuid, logo text) returns void
language plpgsql security definer set search_path='' as $body$
begin
 if not public.org_capability(org,'organization.manage') or not exists(select 1 from public.organizations where id=org and kind='agency')
 then raise exception 'NOT_PERMITTED' using errcode='42501'; end if;
 if coalesce(logo,'')='' then delete from public.agency_referral_branding where organization_id=org;
 else insert into public.agency_referral_branding(organization_id,logo_url) values(org,logo)
 on conflict(organization_id) do update set logo_url=excluded.logo_url; end if;
end
$body$;
revoke all on function public.save_agency_referral_logo(uuid,text) from public,anon;
grant execute on function public.save_agency_referral_logo(uuid,text) to authenticated;

create function public.outlook_referral_context(presentation uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'organization_id', p.organization_id, 'submission_id', s.id, 'privacy_version', pr.privacy_version,
    'summary', coalesce(pr.snapshot->>'summary',''), 'job_title', pr.snapshot->>'job_title',
    'recipient', lower(trim(ac.contact_email)), 'is_test', o.is_test,
    'recipient_name',coalesce(ac.contact_name,''),'agency_name',o.name,'agency_logo',coalesce(brand.logo_url,''),
    'recruiter_name',coalesce(profile.full_name,''),'recruiter_title',coalesce(profile.professional_title,''),
    'recruiter_phone',coalesce(profile.contact_phone,''),'anonymous',coalesce((pr.snapshot->>'anonymous')::boolean,false),
    'candidate_name',case when not coalesce((pr.snapshot->>'anonymous')::boolean,false) then pr.snapshot->>'full_name' end,
    'candidate_headline',case when not coalesce((pr.snapshot->>'anonymous')::boolean,false) then pr.snapshot->>'headline' end,
    'candidate_city',case when not coalesce((pr.snapshot->>'anonymous')::boolean,false) then pr.snapshot->>'city' end)
  from public.client_presentations pr
  join public.candidate_placements p on p.id=pr.placement_id
  join public.candidate_submissions s on s.id=pr.submission_id and s.placement_id=p.id
  join public.jobs j on j.id=p.job_id and j.client_id=pr.client_id
  join public.organizations o on o.id=p.organization_id
  join public.agency_clients ac on ac.id=pr.client_id and ac.organization_id=p.organization_id
  left join public.account_settings profile on profile.user_id=auth.uid()
  left join public.agency_referral_branding brand on brand.organization_id=o.id
  where pr.id=presentation and pr.revoked_at is null and pr.shared_by=auth.uid()
    and s.status='sent' and ac.active and public.can_manage_placement(p.id)
    and o.kind='agency'
    and (s.requested_by=auth.uid() or public.org_capability(p.organization_id,'candidates.all'))
    and (o.is_test or exists (
      select 1 from public.client_portal_members m join auth.users u on u.id=m.user_id
      where m.client_id=ac.id and m.active and u.email_confirmed_at is not null
        and lower(u.email)=lower(trim(ac.contact_email))
    ))
$$;
revoke all on function public.outlook_referral_context(uuid) from public,anon;
grant execute on function public.outlook_referral_context(uuid) to authenticated;


create function public.outlook_referral_opinion_allowed(presentation uuid, opinion text) returns boolean
language plpgsql stable security definer set search_path='' as $body$
declare context jsonb; person public.candidates; part text;
begin
  context:=public.outlook_referral_context(presentation);
  if context is null or opinion is null or length(opinion)>4000 then return false; end if;
  if not coalesce((context->>'anonymous')::boolean,false) then return true; end if;
  if opinion ~ '[[:digit:]][[:digit:] .()+-]{6,}' or opinion ~ '[^[:space:]]+@[^[:space:]]+' then return false; end if;
  select c.* into person from public.client_presentations pr join public.candidate_placements p on p.id=pr.placement_id
  join public.candidates c on c.id=p.candidate_id where pr.id=presentation;
  foreach part in array regexp_split_to_array(concat_ws(' ',person.full_name,person.city),'[[:space:]]+') loop
    if length(part)>=2 and position(lower(part) in lower(opinion))>0 then return false; end if;
  end loop;
  return true;
end
$body$;
revoke all on function public.outlook_referral_opinion_allowed(uuid,text) from public,anon;
grant execute on function public.outlook_referral_opinion_allowed(uuid,text) to authenticated;

create function public.outlook_replies_for_placement(placement uuid)
returns table(id uuid, submission_id uuid, body text, received_at timestamptz)
language sql stable security definer set search_path='' as $$
  select r.id, d.submission_id, r.body, r.received_at
  from public.outlook_referral_replies r
  join public.outlook_referral_deliveries d on d.id=r.delivery_id
  join public.client_presentations pr on pr.id=d.presentation_id
  where pr.placement_id=placement and public.can_manage_placement(placement)
    and d.accepted_at is not null and d.provider_message_id is not null
  order by r.received_at desc, r.id
  limit 50
$$;
revoke all on function public.outlook_replies_for_placement(uuid) from public,anon;
grant execute on function public.outlook_replies_for_placement(uuid) to authenticated;

commit;
