import {createHash} from 'node:crypto';
import {organizationDocumentFormat} from './organization-document-formats.mjs';

export const GOOD_JOB_ORG = '9ebb58cd-1ebb-41bd-9b6f-07883551cac9';
export const MAX_CV_BYTES = 3 * 1024 * 1024;
const MAX_BODY_BYTES = MAX_CV_BYTES + 16 * 1024;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fields = new Set(['full_name', 'email', 'desired_work_field', 'desired_work_region', 'cv']);
const sha = value => createHash('sha256').update(value).digest();
const reply = (status, code) => Response.json({code}, {status, headers: {'Cache-Control':'no-store'}});

async function readMultipart(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks = [];
  let size = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return new Response(Buffer.concat(chunks, size), {headers:{'Content-Type':request.headers.get('content-type')}}).formData();
}

function validBytes(extension, bytes) {
  if (extension === 'pdf') return bytes.subarray(0, 5).toString() === '%PDF-';
  if (extension === 'docx') return bytes.subarray(0, 4).equals(Buffer.from([0x50,0x4b,0x03,0x04]))
    && bytes.includes('[Content_Types].xml') && bytes.includes('word/document.xml');
  try { return !new TextDecoder('utf-8', {fatal:true}).decode(bytes).includes('\0'); }
  catch { return false; }
}

export async function receiveGoodJobCandidate(request, {authorize, persist}) {
  const token = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!token) return reply(401, 'unauthorized');
  const digest = sha(token).toString('hex');
  try {
    if (!await authorize(digest)) return reply(401, 'unauthorized');
  } catch { return reply(503, 'unavailable'); }
  const submission = (request.headers.get('idempotency-key') ?? '').toLowerCase();
  if (!uuid.test(submission)) return reply(400, 'invalid_submission_id');
  if (!/^multipart\/form-data\s*;/i.test(request.headers.get('content-type') ?? '')) return reply(415, 'multipart_required');
  if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES) return reply(413, 'too_large');

  let form;
  try { form = await readMultipart(request); }
  catch { return reply(400, 'invalid_form'); }
  if (!form) return reply(413, 'too_large');
  for (const key of form.keys()) {
    if (!fields.has(key) || form.getAll(key).length !== 1) return reply(400, 'invalid_form');
  }
  const name = form.get('full_name');
  const email = form.get('email');
  const field = form.get('desired_work_field');
  const region = form.get('desired_work_region');
  const validText = (value, max) => typeof value === 'string' && value.trim().length > 0
    && value.trim().length <= max && !/[\u0000-\u001f\u007f]/.test(value);
  if (!validText(name, 160) || !validText(email, 254) || !validText(field, 160) || !validText(region, 240)
    || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email.trim())) return reply(400, 'invalid_fields');

  const cv = form.get('cv');
  let attachment = null;
  if (cv !== null) {
    if (typeof cv === 'string' || !cv.size) return reply(400, 'invalid_cv');
    if (cv.size > MAX_CV_BYTES) return reply(413, 'too_large');
    const format = organizationDocumentFormat(cv.name);
    const label = cv.name.replace(/[\\/\u0000-\u001f\u007f]/g, '').trim().slice(0, 240);
    if (!format || !label) return reply(415, 'unsupported_cv');
    const bytes = Buffer.from(await cv.arrayBuffer());
    if (!validBytes(format.extension, bytes)) return reply(415, 'unsupported_cv');
    attachment = {...format, label, bytes};
  }

  const record = {submission, candidate_name:name.trim(), candidate_email:email.trim().toLowerCase(),
    work_field:field.trim(), work_region:region.trim()};
  const fingerprint = sha(JSON.stringify([record, attachment?.label, attachment && sha(attachment.bytes).toString('hex')])).toString('hex');
  try {
    const result = await persist({...record, fingerprint, digest}, attachment);
    if (result === 'created') return reply(201, 'accepted');
    if (result === 'replayed' || result === 'duplicate') return reply(200, 'accepted');
    if (result === 'conflict') return reply(409, 'submission_conflict');
  } catch { /* Avoid exposing applicant details and internal responses. */ }
  return reply(503, 'unavailable');
}
