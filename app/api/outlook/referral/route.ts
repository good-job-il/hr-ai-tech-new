import {createHash} from 'node:crypto';
import {issueGuestReferralLink} from '../../../../lib/referral-guest-link.mjs';
import {createClient} from '@supabase/supabase-js';
import {outlookAddress,outlookConnection,outlookId,verifiedOutlookToken} from '../../../../lib/outlook-referral-connection.mjs';
import {sendOutlookReferral} from '../../../../lib/outlook-referral.mjs';
import {agencyReferralDraft} from '../../../../lib/agency-referral-draft.mjs';

export const runtime='nodejs';
export const maxDuration=45;
const error=(code:string,status:number)=>Response.json({error:code},{status});

export async function POST(request:Request){
  const authorization=request.headers.get('authorization');
  if(!authorization?.startsWith('Bearer '))return error('NOT_AUTHENTICATED',401);
  let input;
  try{input=await request.json()}catch{return error('INVALID_REFERRAL',400)}
  if(!input||typeof input.presentation!=='string'||!outlookId.test(input.presentation)||
    !['preview','send'].includes(input.action)||!['he','en'].includes(input.lang))return error('INVALID_REFERRAL',400);

  const connection=outlookConnection(), url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, service=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!connection||!url||!key||!service)return error('OUTLOOK_NOT_CONNECTED',503);
  const auth={persistSession:false,autoRefreshToken:false};
  const user=createClient(url,key,{auth,global:{headers:{Authorization:authorization}}});
  const actor=await user.auth.getUser(authorization.slice(7));
  if(actor.error||!actor.data.user)return error('NOT_AUTHENTICATED',401);

  const reviewed=await user.rpc('outlook_referral_context',{presentation:input.presentation});
  const context=reviewed.data as {organization_id:string;is_test:boolean;privacy_version:number;submission_id:string;recipient:string;summary:string;job_title:string}|null;
  if(reviewed.error||!context||context.organization_id!==connection.organization)return error('SEND_NOT_ALLOWED',403);
  const recipient=context.is_test?connection.testRecipient:context.recipient;
  if(!recipient||!outlookAddress.test(recipient))return error('NO_APPROVED_RECIPIENT',409);
  let draft;
  try{
    if(input.approved!==true)throw Error('REVIEW_REQUIRED');
    draft=agencyReferralDraft(context,{presentation:input.presentation,lang:input.lang,
      screeningDate:input.screeningDate,opinion:input.opinion,previewOnly:true});
  }catch{return error('REVIEW_REQUIRED',409)}
  const allowed=await user.rpc('outlook_referral_opinion_allowed',{presentation:input.presentation,opinion:input.opinion});
  if(allowed.error||allowed.data!==true)return error('REVIEW_REQUIRED',409);
  const fingerprint=createHash('sha256').update(draft.html).digest('hex');
  if(input.action==='preview')return Response.json({recipient,subject:draft.subject,text:draft.text,fingerprint});
  if(input.recipient!==recipient||input.subject!==draft.subject||input.text!==draft.text||input.fingerprint!==fingerprint)return error('REVIEW_REQUIRED',409);

  let token:string;
  try{token=await verifiedOutlookToken(connection)}catch{return error('OUTLOOK_AUTH_REQUIRED',503)}
  const admin=createClient(url,service,{auth});
  const reservation=await admin.from('outlook_referral_deliveries').insert({
    presentation_id:input.presentation,submission_id:context.submission_id,privacy_version:context.privacy_version,
    sent_by:actor.data.user.id,mailbox:connection.mailbox,recipient,
  }).select('id').single();
  if(reservation.error)return error(reservation.error.code==='23505'?'ALREADY_REQUESTED':'SEND_NOT_ALLOWED',409);
  const id=reservation.data.id;
  let outcome;
  try{
    const guestLink=await issueGuestReferralLink(user,input.presentation,input.lang);
    if(!guestLink)throw new Error('GUEST_LINK_NOT_AVAILABLE');
    const delivery=agencyReferralDraft(context,{presentation:input.presentation,lang:input.lang,
      screeningDate:input.screeningDate,opinion:input.opinion,guestLink});
    outcome=await sendOutlookReferral(token,{referralId:id,mailbox:connection.mailbox,recipient,subject:draft.subject,body:delivery.html})
  }
  catch{outcome='rejected'}
  if(outcome==='rejected'){
    const cleanup=await admin.from('outlook_referral_deliveries').delete().eq('id',id).is('accepted_at',null);
    return cleanup.error?error('DELIVERY_UNKNOWN_DO_NOT_RESEND',502):error('PROVIDER_REJECTED',502);
  }
  if(outcome==='unknown')return error('DELIVERY_UNKNOWN_DO_NOT_RESEND',502);
  return Response.json({status:'accepted'},{status:202});
}
