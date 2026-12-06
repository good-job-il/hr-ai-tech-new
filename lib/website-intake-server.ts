import {createClient} from '@supabase/supabase-js';
import {receiveGoodJobCandidate} from './good-job-intake.mjs';

type IntakeRecord = {submission:string; candidate_name:string; candidate_email:string; work_field:string|null; work_region:string|null; candidate_phone?:string; contact_form?:boolean; fingerprint:string; digest:string};
type Attachment = {bytes:Buffer; extension:string; mime:string; label:string};
type Endpoint = 'legacy'|'api'|'webhook';
const canonicalMapping = {full_name:'full_name',email:'email',desired_work_field:'desired_work_field',desired_work_region:'desired_work_region',cv:'cv'};

export async function receiveWebsiteIntake(request: Request, endpoint: Endpoint) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) return Response.json({code:'unavailable'}, {status:503, headers:{'Cache-Control':'no-store'}});
  const db = createClient(url, secret, {auth:{persistSession:false, autoRefreshToken:false}});
  let organizationId: string | null = null;
  return receiveGoodJobCandidate(request, {
    async authorize(digest: string) {
      if (endpoint !== 'legacy') {
        const result = await db.rpc('resolve_external_website_intake', {digest});
        if (result.error) throw result.error;
        if (typeof result.data?.organization_id === 'string') {
          const org = result.data.organization_id;
          organizationId = org;
          return {
            organizationId:org,
            mapping:endpoint === 'webhook' ? result.data.mapping : canonicalMapping,
            async recordReceipt(receipt:string, hasCv:boolean) {
              const {data,error} = await db.rpc('record_external_website_intake',{digest,expected_org:org,receipt,has_cv:hasCv,endpoint});
              if (error || data !== true) throw Error('RECEIPT_NOT_RECORDED');
            },
          };
        }
        if (endpoint === 'webhook') return false;
      }
      const result = await db.rpc('resolve_website_intake', {digest});
      if (result.error) throw result.error;
      organizationId = typeof result.data === 'string' ? result.data : null;
      return organizationId !== null;
    },
    async persist(record: IntakeRecord, attachment: Attachment | null) {
      if (!organizationId) return null;
      const storage = db.storage.from('organization-cvs');
      const path = attachment ? `${organizationId}/${record.submission}/intake-${crypto.randomUUID()}.${attachment.extension}` : null;
      if (path && attachment) {
        const upload = await storage.upload(path, attachment.bytes, {contentType:attachment.mime, cacheControl:'0', upsert:false});
        if (upload.error) return null;
      }

      const result = await db.rpc('submit_website_candidate_v2', {candidate_phone:null, contact_form:false, ...record, expected_org:organizationId, cv_path:path, cv_label:attachment?.label ?? null});
      // An uncertain transport failure can occur after commit. Preserve that upload for safe reconciliation.
      if (path && (['replayed','duplicate','conflict','invalid_phone'].includes(result.data) || /^\d{5}$/.test(result.error?.code ?? '') || result.error?.code === 'P0001')) {
        await storage.remove([path]);
      }
      return result.error ? null : result.data;
    },
  });
}
