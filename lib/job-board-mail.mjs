import {createHmac, timingSafeEqual} from 'node:crypto';
import {readBody} from './good-job-intake.mjs';

import {boardNames} from './application-sources.mjs';
export {boardNames};
export const jobMailId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const mailAddress = /^[^\s<>@,;]+@[^\s<>@.,;]+(?:\.[^\s<>@.,;]+)+$/;
const equal = (left, right) => left.length === right.length && timingSafeEqual(left, right);

export function jobBoardMailConfig(env) {
  const domain = env.JOB_BOARD_INBOUND_DOMAIN?.toLowerCase();
  const addressKey = env.JOB_BOARD_ADDRESS_KEY;
  const signingSecret = env.JOB_BOARD_WEBHOOK_SECRET;
  if (!domain || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(domain) ||
      !addressKey || !/^[a-f0-9]{64}$/i.test(addressKey) ||
      !signingSecret || !/^whsec_[A-Za-z0-9+/]+={0,2}$/.test(signingSecret) ||
      !env.JOB_BOARD_RESEND_API_KEY) return null;
  return {domain, addressKey, signingSecret, apiKey:env.JOB_BOARD_RESEND_API_KEY, jobsAiDirectSenderVerified:env.JOB_BOARD_JOBSAI_DIRECT_SENDER_VERIFIED==='true'};
}

export function jobBoardAddress(job, board, {domain,addressKey}) {
  const identifier = job.toLowerCase().replaceAll('-', '');
  const proof = createHmac('sha256',addressKey).update(board + '/' + identifier).digest('hex').slice(0,20);
  return board + '.' + identifier + '.' + proof + '@' + domain;
}

function resolveAddress(recipient, config) {
  if (typeof recipient !== 'string') return null;
  const match = /^(alljobs|drushim|jobmaster|jobsai)\.([0-9a-f]{32})\.[0-9a-f]{20}@[^@]+$/.exec(recipient.toLowerCase());
  if (!match) return null;
  const [,board,id] = match;
  const job = [id.slice(0,8),id.slice(8,12),id.slice(12,16),id.slice(16,20),id.slice(20)].join('-');
  const address = jobBoardAddress(job,board,config);
  if (!equal(Buffer.from(recipient.toLowerCase()),Buffer.from(address))) return null;
  return {job,board};
}

function authenticated(headers, payload, secret, now) {
  const id = headers.get('svix-id') ?? '';
  const time = headers.get('svix-timestamp') ?? '';
  if (!/^[a-z0-9_-]{1,128}$/i.test(id) || !/^\d{1,12}$/.test(time) || Math.abs(now / 1000 - Number(time)) > 300) return false;
  const expected = createHmac('sha256',Buffer.from(secret.slice(6),'base64')).update(id + '.' + time + '.').update(payload).digest();
  return (headers.get('svix-signature') ?? '').split(' ').some(signature => {
    if (!/^v1,[A-Za-z0-9+/]{43}=$/.test(signature)) return false;
    return equal(expected,Buffer.from(signature.slice(3),'base64'));
  });
}

export async function receiveJobBoardMail(request, config, persist, now=Date.now()) {
  const payload = await readBody(request,64 * 1024);
  if (!payload) return Response.json({status:'invalid'},{status:413});
  if (!authenticated(request.headers,payload,config.signingSecret,now)) return Response.json({status:'unauthorized'},{status:401});
  let event;
  try { event=JSON.parse(payload.toString('utf8')); }
  catch { return Response.json({status:'invalid'},{status:400}); }
  const mail = event?.data;
  if (event?.type !== 'email.received' || !jobMailId.test(mail?.email_id ?? '') || !Array.isArray(mail.to)) {
    return Response.json({status:'ignored'});
  }
  const recipients = [...new Set(mail.to.filter(value => typeof value === 'string').map(value => value.toLowerCase()))]
    .map(value => resolveAddress(value,config)).filter(Boolean);
  if (recipients.length !== 1) return Response.json({status:'ignored'});
  if (recipients[0].board === 'jobsai' && !config.jobsAiDirectSenderVerified) {
    return Response.json({status:'review_in_provider'});
  }
  const sender = typeof mail.from === 'string' ? mail.from.trim() : '';
  const mailbox = /^([^<>]*)<([^<>]+)>$/.exec(sender);
  const email = (mailbox?.[2] ?? sender).trim().toLowerCase();
  const name = (mailbox?.[1]?.trim().replace(/^"|"$/g,'') || email).slice(0,160);
  if (!mailAddress.test(email) || email.length > 254 || /[\x00-\x1f\x7f]/.test(name)) return Response.json({status:'ignored'});
  try {
    const status = await persist({job:recipients[0].job,board:recipients[0].board,delivery:mail.email_id,email,name,
      attachments:Array.isArray(mail.attachments) ? mail.attachments : []});
    return Response.json({status},{status:status === 'unavailable' ? 503 : 200});
  } catch { return Response.json({status:'unavailable'},{status:503}); }
}
