import {timingSafeEqual} from 'node:crypto';

export const outlookId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const outlookAddress = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export function outlookConnection(env = process.env) {
  const {OUTLOOK_REFERRAL_TENANT_ID:tenant, OUTLOOK_REFERRAL_CLIENT_ID:client,
    OUTLOOK_REFERRAL_CLIENT_SECRET:secret, OUTLOOK_REFERRAL_REFRESH_TOKEN:refresh,
    OUTLOOK_REFERRAL_MAILBOX:mailbox, OUTLOOK_REFERRAL_ORGANIZATION_ID:organization,
    OUTLOOK_REFERRAL_TEST_RECIPIENT:testRecipient, CRON_SECRET:cron} = env;
  if (![tenant,client,organization].every(value=>outlookId.test(value??'')) ||
      !outlookAddress.test(mailbox??'') || mailbox!==mailbox.toLowerCase() || !secret || !refresh || !cron) return null;
  return {tenant,client,secret,refresh,mailbox,organization,testRecipient,cron};
}

export function authorizedOutlookSync(header, secret) {
  const a=Buffer.from(header??''), b=Buffer.from('Bearer '+secret);
  return a.length===b.length && timingSafeEqual(a,b);
}

export async function verifiedOutlookToken(connection, transport=fetch) {
  const {tenant,client,secret,refresh,mailbox}=connection;
  const response=await transport('https://login.microsoftonline.com/'+tenant+'/oauth2/v2.0/token',{
    method:'POST',
    body:new URLSearchParams({client_id:client,client_secret:secret,refresh_token:refresh,
      grant_type:'refresh_token',scope:'https://graph.microsoft.com/User.Read https://graph.microsoft.com/Mail.Send https://graph.microsoft.com/Mail.Read offline_access'}),
    signal:AbortSignal.timeout(12000),redirect:'error',
  });
  if (!response.ok) throw new Error('OUTLOOK_AUTH_REQUIRED');
  const {access_token:token}=await response.json();
  if (typeof token!=='string'||!token) throw new Error('OUTLOOK_AUTH_REQUIRED');
  const identity=await transport('https://graph.microsoft.com/v1.0/me?$select=mail',{
    headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(12000),redirect:'error',
  });
  if (!identity.ok || (await identity.json()).mail?.trim().toLowerCase()!==mailbox) throw new Error('OUTLOOK_MAILBOX_MISMATCH');
  return token;
}
