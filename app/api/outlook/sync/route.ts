import {createClient} from '@supabase/supabase-js';
import {authorizedOutlookSync,outlookConnection,verifiedOutlookToken} from '../../../../lib/outlook-referral-connection.mjs';
import {syncOutlookReferrals} from '../../../../lib/outlook-referral-sync.mjs';
export const runtime='nodejs';
export const maxDuration=60;

export async function GET(request:Request){
  const connection=outlookConnection(), url=process.env.NEXT_PUBLIC_SUPABASE_URL, key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!connection||!url||!key)return new Response(null,{status:503});
  if(!authorizedOutlookSync(request.headers.get('authorization'),connection.cron))return new Response(null,{status:401});
  const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const mailbox=connection.mailbox;
  try{
    const records=await admin.from('outlook_referral_deliveries').select('id,recipient,requested_at,accepted_at,provider_message_id,outlook_referral_replies(provider_message_id)')
      .eq('mailbox',mailbox).order('requested_at').limit(500);
    if(records.error||records.data.length===500)throw new Error('OUTLOOK_DELIVERY_SCAN_LIMIT');
    const deliveries=records.data.map(row=>({id:row.id,recipient:row.recipient,requestedAt:row.requested_at,
      sentAt:row.accepted_at,providerMessageId:row.provider_message_id,
      replyIds:row.outlook_referral_replies.map(r=>r.provider_message_id)}));
    if(!deliveries.length)return Response.json({sent:0,replies:0});
    const token=await verifiedOutlookToken(connection);
    const result=await syncOutlookReferrals({token,mailbox,deliveries,earliest:deliveries[0].requestedAt,storage:{
      async confirmSent(id:string,messageId:string,at:string){
        const result=await admin.from('outlook_referral_deliveries').update({provider_message_id:messageId,accepted_at:at})
          .eq('mailbox',mailbox).eq('id',id).is('provider_message_id',null);
        if(result.error)throw new Error('OUTLOOK_SENT_RECORD_FAILED');
      },
      async saveReply(reply:{referralId:string;messageId:string;receivedAt:string;body:string}){
        const result=await admin.from('outlook_referral_replies').insert({delivery_id:reply.referralId,mailbox,
          provider_message_id:reply.messageId,received_at:reply.receivedAt,body:reply.body});
        if(result.error&&result.error.code!=='23505')throw new Error('OUTLOOK_REPLY_RECORD_FAILED');
      },
    }});
    return Response.json(result);
  }catch{return Response.json({error:'OUTLOOK_SYNC_FAILED'},{status:502})}
}
