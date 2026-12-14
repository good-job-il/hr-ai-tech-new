import {createClient} from '@supabase/supabase-js';
import {fetchPublicJobPage,JobSourceError,publicJobUrl} from '../../../lib/public-job-page.mjs';
import {previewJobLink} from '../../../lib/job-link-import.mjs';

export const runtime='nodejs';
export const maxDuration=30;
const headers={'Cache-Control':'private, no-store'};
const failure=(status:number,error:string)=>Response.json({error},{status,headers});

export async function POST(request:Request){
  const authorization=request.headers.get('authorization');
  if(!authorization?.startsWith('Bearer ')||authorization.length===7)return failure(401,'sign_in');
  const project=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if(!project||!key)return failure(503,'source_unavailable');
  try{
    const user=createClient(project,key,{auth:{persistSession:false,autoRefreshToken:false},
      global:{headers:{Authorization:authorization}}});
    const authenticated=await user.auth.getUser(authorization.slice(7));
    if(authenticated.error||!authenticated.data.user)return failure(401,'sign_in');
    const rights=await user.rpc('is_platform_admin');
    if(rights.error||rights.data!==true)return failure(403,'admin_required');
    const payload=await request.json().catch(()=>null);
    const url=publicJobUrl(payload?.url).href;
    const cutoff=AbortSignal.timeout(21000);
    const preview=await previewJobLink(url,(target:string)=>fetchPublicJobPage(target,AbortSignal.any([request.signal,cutoff,AbortSignal.timeout(6500)])));
    return Response.json(preview,{headers});
  }catch(error){
    if(error instanceof JobSourceError&&error.message==='invalid_url')return failure(400,'invalid_url');
    if(error instanceof JobSourceError&&error.message==='source_blocks_import')return failure(422,'source_blocks_import');
    if(error instanceof JobSourceError&&/^source_(?:denied|busy|dns|timeout|tls|connection|format|http_\d{3})$/u.test(error.message))return failure(422,error.message);
    return failure(422,'source_unavailable');
  }
}
