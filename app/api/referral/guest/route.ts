import {createClient} from '@supabase/supabase-js';
import {guestReferralToken,issueGuestReferralLink,referralTokenDigest} from '../../../../lib/referral-guest-link.mjs';
import {outlookId} from '../../../../lib/outlook-referral-connection.mjs';

const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex'};
const fail=(status:number)=>new Response(null,{status,headers});
const auth={persistSession:false,autoRefreshToken:false};

export async function POST(request:Request){
  let input;
  try{input=await request.json()}catch{return fail(400)}
  if(!input||typeof input!=='object')return fail(400);
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  if(!url)return fail(503);
  if(input.action==='issue'){
    const authorization=request.headers.get('authorization');
    const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if(!authorization?.startsWith('Bearer '))return fail(401);
    if(!key)return fail(503);
    if(typeof input.presentation!=='string'||!outlookId.test(input.presentation)||!['he','en'].includes(input.lang))return fail(400);
    const caller=createClient(url,key,{auth,global:{headers:{Authorization:authorization}}});
    const link=await issueGuestReferralLink(caller,input.presentation,input.lang);
    return link?Response.json({link},{headers}):fail(403);
  }
  if(input.action!=='view'||typeof input.token!=='string'||!guestReferralToken.test(input.token))return fail(404);
  const service=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!service)return fail(503);
  const admin=createClient(url,service,{auth});
  const result=await admin.rpc('read_referral_guest_link',{digest:referralTokenDigest(input.token)});
  if(result.error)return fail(503);
  return result.data?Response.json(result.data,{headers}):fail(404);
}
