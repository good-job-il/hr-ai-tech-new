import {createHash,randomBytes} from 'node:crypto';
export const guestReferralToken=/^[A-Za-z0-9_-]{43}$/;

export function referralTokenDigest(token){
  return createHash('sha256').update(token).digest('hex');
}

export async function issueGuestReferralLink(client,presentation,lang){
  const token=randomBytes(32).toString('base64url');
  const result=await client.rpc('issue_referral_guest_link',{presentation,digest:referralTokenDigest(token)});
  if(result.error||result.data!==true)return null;
  return 'https://www.hr-ai.tech/referral?lang='+lang+'#'+token;
}
