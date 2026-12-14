import {createHash,randomBytes} from 'node:crypto';
export const guestReferralToken=/^[A-Za-z0-9_-]{43}$/;

export function referralTokenDigest(token){
  return createHash('sha256').update(token).digest('hex');
}

export function guestReferralOrigin(env=process.env){
  const production='https://www.hr-ai.tech';
  if(env.VERCEL_ENV!=='preview')return production;
  const configured=env.NEXT_PUBLIC_SITE_URL||(env.VERCEL_URL?'https://'+env.VERCEL_URL:'');
  try{
    const url=new URL(configured);
    return url.protocol==='https:'&&!url.username&&!url.password&&url.pathname==='/'&&!url.search&&!url.hash
      &&!['www.hr-ai.tech','hr-ai.tech'].includes(url.hostname)?url.origin:null;
  }catch{return null}
}

export async function issueGuestReferralLink(client,presentation,lang){
  const origin=guestReferralOrigin();
  if(!origin)return null;
  const token=randomBytes(32).toString('base64url');
  const result=await client.rpc('issue_referral_guest_link',{presentation,digest:referralTokenDigest(token)});
  if(result.error||result.data!==true)return null;
  return origin+'/referral?lang='+lang+'#'+token;
}
