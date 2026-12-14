begin;

create table public.referral_guest_links (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  presentation_id uuid not null references public.client_presentations(id) on delete cascade,
  member_id uuid not null references auth.users(id) on delete cascade,
  shared_at timestamptz not null,
  privacy_version integer not null,
  expires_at timestamptz not null default (now() + interval '7 days')
);
create index referral_guest_links_presentation_idx on public.referral_guest_links(presentation_id);
alter table public.referral_guest_links enable row level security;
revoke all on public.referral_guest_links from public,anon,authenticated;

create function public.issue_referral_guest_link(presentation uuid, digest text)
returns boolean language plpgsql security definer set search_path='' as $body$
begin
  if digest is null or digest !~ '^[0-9a-f]{64}$' or public.outlook_referral_context(presentation) is null then
    return false;
  end if;

  insert into public.referral_guest_links(token_hash,presentation_id,member_id,shared_at,privacy_version)
  select digest,pr.id,m.user_id,pr.shared_at,pr.privacy_version
  from public.client_presentations pr
  join public.agency_clients ac on ac.id=pr.client_id and ac.active
  join public.client_portal_members m on m.client_id=ac.id and m.active
  join auth.users u on u.id=m.user_id and u.email_confirmed_at is not null
    and lower(u.email)=lower(trim(ac.contact_email))
  where pr.id=presentation and pr.revoked_at is null and pr.shared_by=auth.uid()
    and public.can_manage_placement(pr.placement_id);
  return found;
end
$body$;
revoke all on function public.issue_referral_guest_link(uuid,text) from public,anon;
grant execute on function public.issue_referral_guest_link(uuid,text) to authenticated;

create function public.read_referral_guest_link(digest text)
returns jsonb language sql stable security definer set search_path='' as $body$
 select jsonb_build_object('presentation',pr.id,'job_title',pr.snapshot->>'job_title',
   'agency',o.name,'anonymous',coalesce((pr.snapshot->>'anonymous')::boolean,false),
   'name',case when not coalesce((pr.snapshot->>'anonymous')::boolean,false) then pr.snapshot->>'full_name' end,
   'headline',case when not coalesce((pr.snapshot->>'anonymous')::boolean,false) then pr.snapshot->>'headline' end,
   'summary',pr.snapshot->>'summary')
 from public.referral_guest_links l
 join public.client_presentations pr on pr.id=l.presentation_id and pr.revoked_at is null
   and pr.shared_at=l.shared_at and pr.privacy_version=l.privacy_version
 join public.agency_clients ac on ac.id=pr.client_id and ac.active
 join public.organizations o on o.id=ac.organization_id and o.kind='agency'
 join public.client_portal_members m on m.client_id=ac.id and m.user_id=l.member_id and m.active
 join auth.users u on u.id=m.user_id and u.email_confirmed_at is not null
   and lower(u.email)=lower(trim(ac.contact_email))
 where l.token_hash=digest and l.expires_at>now()
$body$;
revoke all on function public.read_referral_guest_link(text) from public,anon,authenticated;
create function public.resolve_referral_guest_link(token text)
returns jsonb language sql stable security definer set search_path='' as $body$
  select case when token ~ '^[A-Za-z0-9_-]{43}$'
    then public.read_referral_guest_link(encode(sha256(convert_to(token,'UTF8')),'hex'))
  end
$body$;
revoke all on function public.resolve_referral_guest_link(text) from public;
grant execute on function public.resolve_referral_guest_link(text) to anon,authenticated;

-- An access change invalidates existing links even if the recipient is later reactivated.
create function public.invalidate_client_referral_guest_links() returns trigger
language plpgsql security definer set search_path='' as $body$
begin
  if tg_table_name='client_portal_members' then
    delete from public.referral_guest_links l using public.client_presentations pr
      where pr.id=l.presentation_id and pr.client_id=old.client_id and l.member_id=old.user_id;
  else
    delete from public.referral_guest_links l using public.client_presentations pr
      where pr.id=l.presentation_id and pr.client_id=old.id;
  end if;
  return old;
end
$body$;
revoke all on function public.invalidate_client_referral_guest_links() from public,anon,authenticated;
create trigger invalidate_referral_guests_on_member_change
 after update of active or delete on public.client_portal_members for each row
 execute function public.invalidate_client_referral_guest_links();
create trigger invalidate_referral_guests_on_client_change
 after update of active,contact_email,target_organization_id on public.agency_clients for each row
 when (old.active is distinct from new.active or old.contact_email is distinct from new.contact_email
   or old.target_organization_id is distinct from new.target_organization_id)
 execute function public.invalidate_client_referral_guest_links();

commit;
