import {createClient} from '@supabase/supabase-js';
import {boardNames,jobBoardAddress,jobBoardMailConfig,jobMailId} from '../../../../lib/job-board-mail.mjs';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const config = jobBoardMailConfig(process.env);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const reply = (body: object,status = 200) => Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
  if (!config || !url || !key || !process.env.SUPABASE_SECRET_KEY) return reply({status:'unavailable'},503);
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return reply({status:'unauthorized'},401);
  const job = new URL(request.url).searchParams.get('job');
  if (!job || !jobMailId.test(job)) return reply({status:'invalid'},400);
  const client = createClient(url,key,{global:{headers:{Authorization:authorization}},auth:{persistSession:false}});
  const access = await client.rpc('can_copy_job_board_addresses',{vacancy:job});
  if (access.error || access.data !== true) return reply({status:'unavailable'},403);
  return reply({addresses:Object.entries(boardNames).map(([board,label])=>({board,label,address:jobBoardAddress(job,board,config)}))});
}
