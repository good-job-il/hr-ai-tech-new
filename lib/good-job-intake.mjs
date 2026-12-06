import {createHash, randomUUID} from 'node:crypto';
import {organizationDocumentFormat} from './organization-document-formats.mjs';

export const GOOD_JOB_ORG = '9ebb58cd-1ebb-41bd-9b6f-07883551cac9';
export const MAX_CV_BYTES = 3 * 1024 * 1024;
const MAX_BODY_BYTES = MAX_CV_BYTES + 16 * 1024;
const MAX_JSON_BYTES = Math.ceil(MAX_CV_BYTES * 4 / 3) + 16 * 1024;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fields = new Set(['full_name', 'email', 'desired_work_field', 'desired_work_region', 'cv']);
const optionalFields = new Set(['phone', 'form_type']);
const canonicalFields = Object.fromEntries([...fields].map(key => [key,key]));
const sha = value => createHash('sha256').update(value).digest();
const reply = (status, code) => Response.json({code}, {status, headers: {'Cache-Control':'no-store'}});

async function readBody(request, maxBytes) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks = [];
  let size = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks, size);
}

function getMappedField(body, path) {
  if (!path) return null;
  if (body instanceof FormData) {
    const values = body.getAll(path);
    if (values.length > 1) throw Error('ambiguous_fields');
    return values[0] ?? null;
  }
  if (Object.hasOwn(body, path)) return body[path];
  return path.split('.').reduce((item,key) => {
    if (!item || typeof item !== 'object' || !Object.hasOwn(item,key) || ['__proto__','prototype','constructor'].includes(key)) return null;
    return item[key];
  },body);
}

function externalSubmissionId(scope, event) {
  if (!event) return randomUUID();
  if (!/^[\x21-\x7e]{1,200}$/.test(event)) return null;
  const hex = sha(JSON.stringify([scope,event])).toString('hex');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-4${hex.slice(13,16)}-8${hex.slice(17,20)}-${hex.slice(20,32)}`;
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
  let connection;
  try { connection = await authorize(digest); }
  catch { return reply(503, 'unavailable'); }
  if (!connection) return reply(401, 'unauthorized');

  const external = typeof connection === 'object';
  const receive = async (status, code, hasCv = false) => {
    if (external && connection.recordReceipt) {
      const receipt = status >= 500 ? 'unavailable' : status >= 400 ? 'invalid_submission' : code === 'test_passed' ? 'test_passed' : 'received';
      try { await connection.recordReceipt(receipt,hasCv); }
      catch { if (receipt === 'test_passed') return reply(503,'unavailable'); }
    }
    return reply(status,code);
  };
  const event = request.headers.get('idempotency-key');
  const submission = external ? externalSubmissionId(connection.organizationId,event) : (event ?? '').toLowerCase();
  if (!uuid.test(submission ?? '')) return receive(400, 'invalid_submission_id');
  const contentType = request.headers.get('content-type') ?? '';
  const json = external && /^application\/json(?:\s*;|$)/i.test(contentType);
  const formBody = /^multipart\/form-data\s*;/i.test(contentType)
    || external && /^application\/x-www-form-urlencoded(?:\s*;|$)/i.test(contentType);
  if (!json && !formBody) return receive(415, external ? 'unsupported_content_type' : 'multipart_required');
  const limit = json ? MAX_JSON_BYTES : MAX_BODY_BYTES;
  if (Number(request.headers.get('content-length')) > limit) return receive(413, 'too_large');

  let name,email,field,region,cv,phone,contact;
  try {
    const body = await readBody(request,limit);
    if (!body) return receive(413, 'too_large');
    const form = json ? JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(body))
      : await new Response(body,{headers:{'Content-Type':contentType}}).formData();
    if (!form || typeof form !== 'object' || Array.isArray(form)) return receive(400,'invalid_form');
    if (!external && [...form.keys()].some(key => !(fields.has(key) || optionalFields.has(key)) || form.getAll(key).length !== 1)) return receive(400,'invalid_form');
    const mapping = external ? connection.mapping : canonicalFields;
    [name,email,field,region,cv] = [...fields].map(key => getMappedField(form,mapping[key]));
    phone = getMappedField(form, external ? mapping.phone : 'phone');
    const formType = external ? null : getMappedField(form, 'form_type');
    if (formType !== null && formType !== 'contact') return receive(400, 'invalid_fields');
    contact = formType === 'contact';
  } catch { return receive(400, 'invalid_form'); }
  const validText = (value, max) => typeof value === 'string' && value.trim().length > 0
    && value.trim().length <= max && !/[\u0000-\u001f\u007f]/.test(value);
  if (!validText(name, 160) || !validText(email, 254) || (!contact && (!validText(field, 160) || !validText(region, 240)))
    || (contact && (field != null || region != null || cv != null))
    || (phone != null && (!validText(phone, 40) || !/^[+0-9() .-]+$/.test(phone)))
    || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email.trim())) return receive(400, 'invalid_fields');

  let attachment = null;
  if (cv != null && !(external && (cv === '' || cv instanceof File && cv.size === 0 && !cv.name))) {
    let filename, bytes;
    if (json) {
      if (!cv || typeof cv.filename !== 'string' || typeof cv.base64 !== 'string' || !cv.base64.length
        || cv.base64.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(cv.base64) || /=.*[^=]/.test(cv.base64)) return receive(400,'invalid_cv');
      filename = cv.filename;
      bytes = Buffer.from(cv.base64,'base64');
      if (bytes.toString('base64') !== cv.base64) return receive(400,'invalid_cv');
    } else {
      if (typeof cv === 'string' || !cv.size) return receive(400, 'invalid_cv');
      if (cv.size > MAX_CV_BYTES) return receive(413, 'too_large');
      filename = cv.name;
      bytes = Buffer.from(await cv.arrayBuffer());
    }
    if (bytes.length > MAX_CV_BYTES) return receive(413,'too_large');
    const format = organizationDocumentFormat(filename);
    const label = filename.replace(/[\\/\u0000-\u001f\u007f]/g, '').trim().slice(0, 240);
    if (!format || !label || !bytes.length || !validBytes(format.extension, bytes)) return receive(415, 'unsupported_cv');
    attachment = {...format, label, bytes};
  }
  if (external && request.headers.get('x-hr-intake-test') === '1') return receive(200, 'test_passed', !!attachment);

  const record = {submission, candidate_name:name.trim(), candidate_email:email.trim().toLowerCase(),
    work_field:field?.trim() ?? null, work_region:region?.trim() ?? null};
  if (phone != null) record.candidate_phone = phone.trim();
  if (contact) record.contact_form = true;
  const fingerprint = sha(JSON.stringify([record, attachment?.label, attachment && sha(attachment.bytes).toString('hex')])).toString('hex');
  try {
    const result = await persist({...record, fingerprint, digest}, attachment);
    if (result === 'created') return receive(201, 'accepted', !!attachment);
    if (result === 'replayed' || result === 'duplicate') return receive(200, 'accepted', !!attachment);
    if (result === 'invalid_phone') return receive(400, 'invalid_phone');
    if (result === 'conflict') return receive(409, 'submission_conflict');
  } catch { /* Avoid exposing applicant details and internal responses. */ }
  return receive(503, 'unavailable');
}
