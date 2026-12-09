import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createAnonymousCardActionToken, readAnonymousCardActionToken } from '../../../lib/anonymous-card-action-token.mjs';
import { organizationAnonymousProfile } from '../../../lib/organization-anonymous-profile.mjs';
import { employerCandidatePreferences, employerPoolResultFilters, validPoolBaseline } from '../../../lib/employer-pool-results.mjs';
import { withoutNiqqud } from '../../../lib/hebrew-text.mjs';

const goodJobOrganization = '9ebb58cd-1ebb-41bd-9b6f-07883551cac9';
const reviewRoles = new Set(['org_admin','recruitment_manager','hr_manager','team_lead',
  'recruitment_coordinator','internal_coordinator','owner','admin','recruiter']);
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu;
const headers = {'Cache-Control':'private, no-store'};

function error(status: number) {
  return Response.json({error:'Organization search unavailable'}, {status,headers});
}

function filterText(raw: unknown, maximum: number) {
  if (typeof raw !== 'string') return null;
  const value = withoutNiqqud(raw.trim());
  return value.length <= maximum && !/[%_\\]/u.test(value) ? value : null;
}

export async function POST(request: Request) {
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ') || authorization.length === 7) return error(401);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return error(503);

  const input = await request.json().catch(() => null);
  const user = createClient(url, key, {
    auth:{persistSession:false,autoRefreshToken:false},
    global:{headers:{Authorization:authorization},fetch:(input,init) => fetch(input,{...init,cache:'no-store'})},
  });

  try {
    const authentication = await user.auth.getUser(authorization.slice(7));
    if (authentication.error || !authentication.data.user) return error(401);
    const userId = authentication.data.user.id;
    const secret = process.env.SUPABASE_SECRET_KEY;
    if (input?.action !== undefined) {
      return await handleCardAction(user,userId,secret,input);
    }
    return await searchPool(user,userId,secret,input);
  } catch {
    return error(503);
  }
}

type UserClient = SupabaseClient;
type Reviewer = {user_id:string;display_name:string;status:string;role:string};

async function searchPool(user: UserClient, userId: string, secret: string | undefined, input: Record<string,unknown> | null) {
  const company = filterText(input?.company, 120);
  const city = filterText(input?.city, 100);
  const jobTitle = filterText(input?.jobTitle, 120);
  const page = input?.page;
  const createdAfter = input?.createdAfter ?? '';
  const resultFilters = employerPoolResultFilters(input,jobTitle);
  const preferences = employerCandidatePreferences(input?.searchStatus,input?.employmentScope);
  if (!resultFilters || !preferences || company === null || city === null || jobTitle === null || (!company && !city && !jobTitle && !preferences.status && !preferences.desired_employment_scope)
    || (company && company.length < 2) || (city && city.length < 2)
    || (createdAfter !== '' && !validPoolBaseline(createdAfter))
    || typeof page !== 'number' || !Number.isSafeInteger(page) || page < 1 || page > 5000) return error(400);

  // The pool checks active Good Job membership, capability and per-record access.
  const [result,capabilities] = await Promise.all([
    user.rpc('search_good_job_workspace_pool', {
      org:goodJobOrganization,
      filters:{company,company_scope:'previous',city,job_title:jobTitle,pool:'all',...preferences,...resultFilters,...(createdAfter ? {created_after:createdAfter} : {})},
      page:page-1,
    }),
    user.rpc('my_capabilities',{org:goodJobOrganization}),
  ]);
  if (result.error) {
    const denied = result.error.code === '42501' || result.error.message === 'Not permitted';
    return error(denied ? 403 : 503);
  }
  if (!Array.isArray(result.data?.rows) || !Number.isSafeInteger(result.data.count)) return error(503);

  const cards = result.data.rows;
  const canWrite = !capabilities.error && Array.isArray(capabilities.data) && capabilities.data.includes('candidates.write');
  const canReview = canWrite && canRequestReview(capabilities.data);
  const candidates = cards.map((card:{id:string})=>card.id).filter((id:string)=>uuid.test(id));
  const saved = canWrite && secret && candidates.length
    ? await user.from('candidate_shortlist_items').select('candidate_id')
      .eq('organization_id',goodJobOrganization).eq('user_id',userId).is('job_id',null).in('candidate_id',candidates)
    : null;
  const favorites = new Set(saved?.data?.map(row=>row.candidate_id));
  const rows = cards.map((card:{id:string})=>({
    ...organizationAnonymousProfile(card),
    action_ref:canWrite && secret ? createAnonymousCardActionToken(secret,userId,card.id) : null,
    saved:saved?.error ? null : favorites.has(card.id),
    can_review:canReview,
  }));
  return Response.json({total:result.data.count,rows}, {headers});
}

function canRequestReview(capabilities: string[]) {
  return capabilities.includes('candidates.all') || capabilities.includes('candidates.team');
}

async function handleCardAction(user: UserClient, userId: string, secret: string | undefined, input: Record<string,unknown>) {
  const action = input.action;
  if (action !== 'note' && action !== 'save' && action !== 'remove' && action !== 'review' && action !== 'review-options') return error(400);
  if (!secret) return error(503);

  const candidate = readAnonymousCardActionToken(secret,input.ref,userId);
  if (!candidate) return error(403);
  const [card,capabilities] = await Promise.all([
    user.rpc('read_organization_candidate',{candidate}),
    user.rpc('my_capabilities',{org:goodJobOrganization}),
  ]);
  if (card.error || card.data?.organization_id !== goodJobOrganization || card.data.merged_into
    || capabilities.error || !Array.isArray(capabilities.data) || !capabilities.data.includes('candidates.write')) return error(403);
  if ((action === 'review' || action === 'review-options') && !canRequestReview(capabilities.data)) return error(403);

  if (action === 'review-options') {
    const [jobs,people] = await Promise.all([
      user.from('jobs').select('id,title').eq('organization_id',goodJobOrganization).order('title'),
      user.rpc('team_directory',{org:goodJobOrganization}),
    ]);
    if (jobs.error || people.error || !Array.isArray(people.data)) return error(503);
    const reviewers = people.data.flatMap((person:Reviewer)=>person.user_id !== userId && person.status === 'active' && reviewRoles.has(person.role)
      ? [{user_id:person.user_id,display_name:person.display_name,status:person.status,role:person.role}] : []);
    return Response.json({jobs:jobs.data,people:reviewers},{headers});
  }

  let result;
  if (action === 'note' || action === 'review') {
    const note = typeof input.note === 'string' ? input.note.trim() : '';
    if (action === 'note') {
      if (!note || note.length > 4000) return error(400);
      result = await user.rpc('add_candidate_internal_note',{candidate,note});
    } else {
      const {job,reviewer} = input;
      if (note.length > 1000 || typeof job !== 'string' || !uuid.test(job)
        || typeof reviewer !== 'string' || !uuid.test(reviewer)) return error(400);
      result = await user.rpc('request_candidate_staff_review',{candidate,job,reviewer,note});
    }
  } else {
    const list = user.from('candidate_shortlist_items');
    result = action === 'save'
      ? await list.insert({organization_id:goodJobOrganization,user_id:userId,candidate_id:candidate,job_id:null})
      : await list.delete().eq('organization_id',goodJobOrganization).eq('user_id',userId)
        .eq('candidate_id',candidate).is('job_id',null);
  }
  const failure = result.error;
  if (failure && !(action === 'save' && failure.code === '23505')) {
    return error(failure.code === '42501' || failure.message === 'NOT_PERMITTED' ? 403 : 503);
  }
  return Response.json({ok:true},{headers});
}
