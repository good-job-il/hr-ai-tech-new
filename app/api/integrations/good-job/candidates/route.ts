import {createClient} from '@supabase/supabase-js';
import {receiveGoodJobCandidate} from '../../../../../lib/good-job-intake.mjs';

export const runtime = 'nodejs';

type IntakeRecord = {submission:string; candidate_name:string; candidate_email:string; work_field:string; work_region:string; fingerprint:string; digest:string};
type Attachment = {bytes:Buffer; extension:string; mime:string; label:string};

export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) return Response.json({code:'unavailable'}, {status:503, headers:{'Cache-Control':'no-store'}});
  const db = createClient(url, secret, {auth:{persistSession:false, autoRefreshToken:false}});
  let organizationId: string | null = null;
  return receiveGoodJobCandidate(request, {
    async authorize(digest: string) {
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

      const result = await db.rpc('submit_website_candidate', {...record, expected_org:organizationId, cv_path:path, cv_label:attachment?.label ?? null});
      // A transport failure can occur after commit. Preserve that upload for safe retry or reconciliation.
      if (path && (['replayed','duplicate','conflict'].includes(result.data) || /^\d{5}$/.test(result.error?.code ?? '') || result.error?.code === 'P0001')) {
        await storage.remove([path]);
      }
      return result.error ? null : result.data;
    },
  });
}
