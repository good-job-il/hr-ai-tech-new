import {createHash,randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {jobBoardMailConfig,jobMailId,receiveJobBoardMail} from '../../../../lib/job-board-mail.mjs';
import {MAX_CV_BYTES,readBody,validBytes} from '../../../../lib/good-job-intake.mjs';
import {organizationDocumentFormat} from '../../../../lib/organization-document-formats.mjs';

export const runtime = 'nodejs';

type Attachment = {id?: string; filename?: string; content_disposition?: string};
type IncomingApplication = {job: string; board: string; delivery: string; email: string; name: string; attachments: Attachment[]};

export async function POST(request: Request) {
  const config = jobBoardMailConfig(process.env);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!config || !url || !key) return Response.json({status:'unavailable'},{status:503});
  const db = createClient(url,key,{auth:{persistSession:false}});
  return receiveJobBoardMail(request,config,async (mail: IncomingApplication) => {
    const job = await db.from('jobs').select('organization_id').eq('id',mail.job).eq('status','open').maybeSingle();
    if (job.error) return 'unavailable';
    if (!job.data) return 'inactive';
    const storage = db.storage.from('organization-cvs');
    let path: string | null = null;
    let label: string | null = null;
    let digest: string | null = null;
    const documents = mail.attachments.filter(file => file?.content_disposition !== 'inline');
    const cv = documents.length === 1 ? documents[0] : null;
    if (documents.length && !cv) return 'review_in_provider';
    if (cv) {
      const format = organizationDocumentFormat(cv.filename);
      if (!format || !jobMailId.test(cv.id ?? '')) return 'review_in_provider';
      const details = await fetch(`https://api.resend.com/emails/receiving/${mail.delivery}/attachments/${cv.id}`,{
        headers:{Authorization:'Bearer ' + config.apiKey},signal:AbortSignal.timeout(8000),redirect:'error',
      });
      if (!details.ok) return 'unavailable';
      const attachment = await details.json();
      if (typeof attachment.size === 'number' && attachment.size > MAX_CV_BYTES) return 'review_in_provider';
      const download = new URL(attachment.download_url);
      if (download.protocol !== 'https:' || download.username || download.password) return 'unavailable';
      // The download URL comes only from the authenticated provider API response.
      const response = await fetch(download,{signal:AbortSignal.timeout(8000),redirect:'error'});
      if (!response.ok) return 'unavailable';
      const bytes = await readBody(response,MAX_CV_BYTES);
      if (!bytes || !validBytes(format.extension,bytes)) return 'review_in_provider';
      digest = createHash('sha256').update(bytes).digest('hex');
      path = `${job.data.organization_id}/${mail.delivery}/${randomUUID()}.${format.extension}`;
      label = cv.filename?.replace(/[\x00-\x1f\x7f]/g,'').slice(0,160) || 'CV.'+format.extension;
      const upload = await storage.upload(path,bytes,{contentType:format.mime,cacheControl:'0',upsert:false});
      if (upload.error) return 'unavailable';
    }
    const result = await db.rpc('receive_job_board_mail',{vacancy:mail.job,delivery:mail.delivery,board:mail.board,
      applicant_email:mail.email,applicant_name:mail.name,document_path:path,document_label:label,document_sha256:digest});
    if (path && (['replayed','inactive','invalid'].includes(result.data) || /^[0-9A-Z]{5}$/.test(result.error?.code ?? ''))) {
      await storage.remove([path]);
    }
    return result.error ? 'unavailable' : result.data;
  });
}
