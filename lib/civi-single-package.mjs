import {validateMigrationBundle} from './migration-bundle.mjs';

export const civiPackageLimit = 4_000_000;
const maxDocuments = 15;
const maxEvents = 500;
const dateWithOffset = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

/** @typedef {{path:string,extension:string,label:string,primaryCv:boolean}} CiviAttachment */
/** @typedef {{
 * source:string, fullName:string, email:string, phone:string, city:string,
 * history:Record<string,string>[], files:CiviAttachment[],
 * counts:{events:number,referrals:number,work:number,documents:number}
 * }} CiviPackage */

function requirePackage(condition) {
  if (!condition) throw new Error('invalid_package');
}

function text(value, max, required = false) {
  const result = value === undefined ? '' : value;
  requirePackage(typeof result === 'string' && result.length <= max && !result.includes('\0')
    && (!required || result.trim().length > 0));
  return result;
}

/** @returns {Promise<CiviPackage>} */
export async function inspectCiviPackage(manifest, verifyFile) {
  requirePackage(manifest?.provider === 'Civi' && manifest.sourceInstance === 'goodjob');
  const report = await validateMigrationBundle(manifest, verifyFile);
  requirePackage(report.eligibleForDryRun);
  const {candidates,events,referrals,workHistory,documents,jobs,clients} = manifest.sections;
  requirePackage(candidates.records.length === 1 && documents.records.length > 0 && documents.records.length <= maxDocuments);
  requirePackage(events.records.length + referrals.records.length + workHistory.records.length <= maxEvents);
  const candidate = candidates.records[0];
  requirePackage(/^\d{1,20}$/.test(candidate.sourceId));
  const source = text(candidate.sourceId,20,true);
  const fullName = text(candidate.fullName,160,true).trim();
  const email = text(candidate.email,254).trim().toLowerCase();
  const phone = text(candidate.phone,40).trim();
  requirePackage((email === '' || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
    && (phone === '' || /^(?:\+?972|0)[\d() .-]{8,18}$/.test(phone))
    && !!(email || phone));

  const byKind = [
    ['event', events.records], ['referral', referrals.records], ['work', workHistory.records],
  ];
  const history = byKind.flatMap(([section, entries]) => entries.map(entry => {
    const occurred = text(entry.occurredAt,40,true);
    requirePackage(dateWithOffset.test(occurred) && Number.isFinite(Date.parse(occurred)));
    const jobRef = entry.refs.find(ref => ref.section === 'jobs');
    const clientRef = entry.refs.find(ref => ref.section === 'clients');
    return {
      key: `civi-package:${section}:${text(entry.sourceId,180,true)}`,
      kind: text(entry.kind,240,true).trim(),
      occurred_at: occurred,
      source_date_text: text(entry.sourceDate,160,true),
      author: text(entry.author,240),
      body: text(entry.body,40_000),
      job_label: text(jobs.records.find(job => job.sourceId === jobRef?.sourceId)?.name,500),
      client_label: text(clients.records.find(client => client.sourceId === clientRef?.sourceId)?.name,500),
      source_job_id: text(jobRef?.sourceId,160),
    };
  }));
  const files = documents.records.map(entry => {
    const path = text(entry.file.path,320,true).replaceAll('\\','/');
    const extension = path.split('.').at(-1)?.toLowerCase();
    requirePackage(['pdf','docx','txt','jpg','jpeg'].includes(extension));
    return {path, extension, label:text(entry.label,235,true), primaryCv:entry.primaryCv === true};
  });
  requirePackage(new Set(files.map(file => file.path)).size === files.length);
  const primary = files.filter(file => file.primaryCv);
  requirePackage(primary.length === 1 && ['pdf','txt','docx'].includes(primary[0].extension));
  return {
    source,fullName,email,phone,city:text(candidate.city,240),history,files,
    counts:{events:events.records.length,referrals:referrals.records.length,
      work:workHistory.records.length,documents:files.length},
  };
}

export function civiPackagePath(path) {
  if (typeof path !== 'string') return null;
  const normalized = path.replaceAll('\\','/');
  return normalized.split('/').every(part => part && part !== '.' && part !== '..')
    && !/[\x00-\x1f:]/.test(normalized) ? normalized : null;
}
