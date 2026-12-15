import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createClient} from '@supabase/supabase-js';
import {civiPackageLimit,civiPackagePath,inspectCiviPackage} from '../../../../lib/civi-single-package.mjs';
import {brandCiviCv,civiDigest,civiDocument} from '../../../../lib/civi-document-formats.mjs';

export const runtime = 'nodejs';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const pilotOrg = '9ebb58cd-1ebb-41bd-9b6f-07883551cac9';
const noStore = {'Cache-Control':'no-store'};
const reply = (status:number, body:unknown) => Response.json(body,{status,headers:noStore});
const problems: Record<string, string> = {
  CIVI_CHANGED_SNAPSHOT:'changed_snapshot', CIVI_PREVIOUS_IMPORT:'previous_import',
  CIVI_CONTACT_CONFLICT:'contact_conflict', CIVI_INVALID_PACKAGE:'invalid_package',
};

export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) return reply(503,{code:'unavailable'});
  const token = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token || token.length>8192) return reply(401,{code:'unauthenticated'});
  const contentLength = Number(request.headers.get('content-length'));
  if (!Number.isSafeInteger(contentLength) || contentLength<1 || contentLength>civiPackageLimit) {
    return reply(413,{code:'too_large'});
  }
  const db = createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
  const auth = await db.auth.getUser(token);
  if (auth.error || !auth.data.user) return reply(401,{code:'unauthenticated'});
  const org = request.headers.get('x-hr-ai-organization');
  if (org!==pilotOrg) return reply(403,{code:'not_permitted'});

  try {
    const form = await request.formData();
    const rawManifest = form.get('manifest');
    if (typeof rawManifest!=='string' || rawManifest.length>800_000) return reply(422,{code:'invalid_package'});
    const files = new Map<string, Buffer>();
    const hashes = new Map<string, string>();
    for (const [field, value] of form) {
      if (field==='manifest' && typeof value==='string') continue;
      const path = field.startsWith('file:') && typeof value!=='string' ? civiPackagePath(field.slice(5)) : null;
      if (!path || typeof value==='string' || !value.size || files.has(path)) return reply(422,{code:'invalid_package'});
      const bytes = Buffer.from(await value.arrayBuffer());
      files.set(path,bytes);
      hashes.set(path,civiDigest(bytes));
    }
    const verifiedPaths = new Set<string>();
    const prepared = await inspectCiviPackage(JSON.parse(rawManifest),async(entry: {path?:unknown; bytes?:unknown; sha256?:unknown}) => {
      const path = civiPackagePath(entry?.path);
      if (!path || typeof entry.sha256!=='string' || files.get(path)?.length!==entry.bytes || hashes.get(path)!==entry.sha256.toLowerCase()) return false;
      verifiedPaths.add(path);
      return true;
    });
    if (files.size!==verifiedPaths.size) return reply(422,{code:'invalid_package'});
    const fingerprint = civiDigest(JSON.stringify([prepared,[...hashes].sort(([a],[b])=>a.localeCompare(b))]));
    const candidateSeed = civiDigest(`hr-ai:civi:${org}:${prepared.source}`);
    const stableCandidate = `${candidateSeed.slice(0,8)}-${candidateSeed.slice(8,12)}-8${candidateSeed.slice(13,16)}-8${candidateSeed.slice(17,20)}-${candidateSeed.slice(20,32)}`;
    const planArgs = {org,actor:auth.data.user.id,source_id:prepared.source,fingerprint,full_name:prepared.fullName,
      email_address:prepared.email,phone_number:prepared.phone,new_candidate:stableCandidate};
    const plan = await db.rpc('plan_civi_candidate_import',planArgs);
    if (plan.error) return reply(plan.error.code==='42501'?403:409,{code:problems[plan.error.message]??'not_permitted'});
    const candidate = plan.data?.candidate;
    if (typeof candidate!=='string' || !uuid.test(candidate)) return reply(502,{code:'import_failed'});
    if (plan.data.replayed===true) return reply(200,{candidate,replayed:true,events:0,documents:0});

    const docs = prepared.files.map(file=>({
      ...civiDocument(files.get(file.path)!,file.extension),
      label:file.primaryCv && file.extension==='pdf' ? `קורות חיים מקוריים · ${file.label.slice(0, 210)}` : file.label,
      key:file.path,
    }));
    const cv = prepared.files.find(file=>file.primaryCv)!;
    if (cv.extension!=='pdf') {
      const branded = brandCiviCv(files.get(cv.path)!,cv.extension,
        await readFile(join(process.cwd(),'public','brand-hr-v1.png')));
      docs.push({bytes:branded,extension:'docx',mime:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        label:'קורות חיים ממותגים HR‑AI',key:''});
    }
    if (docs.some(doc=>doc.bytes.length>5_242_880)) return reply(413,{code:'too_large'});

    const storage = db.storage.from('organization-cvs');
    const documentRows = [];
    for (const doc of docs) {
      const digest = civiDigest(doc.bytes);
      const path = `${org}/${candidate}/civi-${civiDigest(JSON.stringify([doc.key,digest]))}.${doc.extension}`;
      const upload = await storage.upload(path,doc.bytes,{contentType:doc.mime,cacheControl:'0',upsert:false});
      if (upload.error) {
        const error = upload.error as {statusCode?:string;error?:string};
        if (String(error.statusCode)!=='409' && error.error!=='Duplicate') return reply(502,{code:'import_failed'});
        const existing = await storage.download(path);
        if (!existing.data || civiDigest(Buffer.from(await existing.data.arrayBuffer()))!==digest) return reply(409,{code:'document_conflict'});
      }
      const label = doc.label.toLowerCase().endsWith(`.${doc.extension}`)
        ? doc.label : `${doc.label}.${doc.extension}`;
      documentRows.push({path,label});
    }
    const saved = await db.rpc('finish_civi_candidate_import',{
      ...planArgs,expected_candidate:candidate,city_name:prepared.city,
      history_rows:prepared.history,document_rows:documentRows,
    });
    if (saved.error) {
      // A request can fail after the database commits. Leave content-addressed uploads available for reconciliation.
      return reply(saved.error.code==='42501'?403:409,{code:problems[saved.error.message]??'import_failed'});
    }
    return reply(200,saved.data);
  } catch {
    return reply(422,{code:'invalid_package'});
  }
}
