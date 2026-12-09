import { createClient } from '@supabase/supabase-js';
import { withoutNiqqud } from '../../../lib/hebrew-text.mjs';

const goodJobOrganization = '9ebb58cd-1ebb-41bd-9b6f-07883551cac9';
const headers = {'Cache-Control':'private, no-store'};

function error(status: number) {
  return Response.json({error:'Organization search unavailable'}, {status,headers});
}

function filterText(raw: unknown, maximum: number) {
  if (typeof raw !== 'string') return null;
  const value = withoutNiqqud(raw.trim());
  return value.length <= maximum && !/[%_\\]/u.test(value) ? value : null;
}

function experienceBand(years: unknown) {
  if (typeof years !== 'number' || !Number.isFinite(years) || years < 1) return null;
  if (years < 4) return 'one-to-three';
  if (years < 7) return 'four-to-six';
  return 'seven-plus';
}

export async function POST(request: Request) {
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ') || authorization.length === 7) return error(401);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return error(503);

  const input = await request.json().catch(() => null);
  const company = filterText(input?.company, 120);
  const city = filterText(input?.city, 100);
  const jobTitle = filterText(input?.jobTitle, 120);
  const page = input?.page;
  if (!company || company.length < 2 || city === null || jobTitle === null
    || !Number.isSafeInteger(page) || page < 1 || page > 5000) return error(400);

  const user = createClient(url, key, {
    auth:{persistSession:false,autoRefreshToken:false},
    global:{headers:{Authorization:authorization},fetch:(input,init) => fetch(input,{...init,cache:'no-store'})},
  });
  try {
    // The existing RPC enforces active Good Job membership, capability and per-record access.
    const result = await user.rpc('search_good_job_workspace_pool', {
      org:goodJobOrganization,
      filters:{company,company_scope:'previous',city,job_title:jobTitle,pool:'all',sort_by:'created_at',page_size:'20'},
      page:page-1,
    });
    if (result.error) {
      const denied = result.error.code === '42501' || result.error.message === 'Not permitted';
      return error(denied ? 403 : 503);
    }
    if (!Array.isArray(result.data?.rows) || !Number.isSafeInteger(result.data.count)) return error(503);

    // Forward only the same fixed bands returned by residence search.
    const rows = result.data.rows.map((candidate: {experience_years?:unknown}) => ({
      experience_band:experienceBand(candidate?.experience_years),
    }));
    return Response.json({total:result.data.count,rows}, {headers});
  } catch {
    return error(503);
  }
}
