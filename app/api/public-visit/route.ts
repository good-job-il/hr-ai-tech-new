import {randomUUID} from 'node:crypto';
import {NextRequest,NextResponse} from 'next/server';
import {createClient} from '@supabase/supabase-js';

const cookieName='hr_ai_public_visit';
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

export async function POST(request:NextRequest){
  const headers={'Cache-Control':'no-store'};
  const origin=request.headers.get('origin');
  if(!origin||origin!==request.nextUrl.origin)return new NextResponse(null,{status:403,headers});
  if(request.headers.get('sec-gpc')==='1'||request.headers.get('dnt')==='1')return new NextResponse(null,{status:204,headers});
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,secret=process.env.SUPABASE_SECRET_KEY;
  if(!url||!secret)return new NextResponse(null,{status:503,headers});
  const visitDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jerusalem'}).format(new Date());
  const prior=request.cookies.get(cookieName)?.value?.split('.');
  const existing=prior&&uuid.test(prior[0])?prior[0]:null;
  if(existing&&prior?.[1]===visitDay)return new NextResponse(null,{status:204,headers});
  const visitor=existing??randomUUID();
  const db=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
  const result=await db.from('platform_public_visit_days').upsert({visit_day:visitDay,visitor_key:visitor},{ignoreDuplicates:true});
  const response=new NextResponse(null,{status:result.error?503:204,headers});
  if(!result.error)response.cookies.set(cookieName,visitor+'.'+visitDay,{
    httpOnly:true,secure:request.nextUrl.protocol==='https:',sameSite:'lax',path:'/api/public-visit',maxAge:60*60*24*90,
  });
  return response;
}
