import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {readFile, realpath, stat} from 'node:fs/promises';
import {dirname, isAbsolute, relative, resolve, sep} from 'node:path';
import {pathToFileURL} from 'node:url';

const sections = ['candidates', 'staff', 'clients', 'jobs', 'referrals', 'events', 'workHistory', 'documents'];
const candidateSections = new Set(['referrals', 'events', 'workHistory', 'documents']);
const validId = value => typeof value === 'string' && value.length > 0 && value === value.trim();

async function verifyFile(file, root) {
  if (!validId(file?.path) || isAbsolute(file.path) || !/^[a-f0-9]{64}$/i.test(file.sha256)
    || !Number.isSafeInteger(file.bytes) || file.bytes < 1) return false;

  try {
    const localPath = await realpath(resolve(root, file.path));
    const fromRoot = relative(root, localPath);
    if (!fromRoot || fromRoot === '..' || fromRoot.startsWith('..' + sep) || isAbsolute(fromRoot)) return false;
    const metadata = await stat(localPath);
    if (!metadata.isFile() || metadata.size !== file.bytes) return false;
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(localPath)) hash.update(chunk);
    return hash.digest('hex') === file.sha256.toLowerCase();
  } catch {
    return false;
  }
}

export async function checkMigrationBundle(manifestPath) {
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  if (manifest?.version !== 1 || !validId(manifest.provider) || !validId(manifest.sourceInstance)) {
    throw new Error('Expected a version 1 manifest with provider and sourceInstance');
  }
  const root = await realpath(dirname(resolve(manifestPath)));
  const issues = [];
  const counts = {};
  const keys = new Map();
  const records = new Map();
  const issue = (section, code, row) => issues.push(row === undefined ? {section, code} : {section, code, row});

  if (!Array.isArray(manifest.originals) || manifest.originals.length === 0) {
    issue('originals', 'missing_original_export');
  } else {
    for (const [index, file] of manifest.originals.entries()) {
      if (!await verifyFile(file, root)) issue('originals', 'file_missing_or_changed', index + 1);
    }
  }

  for (const section of sections) {
    const entry = manifest.sections?.[section];
    const rows = Array.isArray(entry?.records) ? entry.records : [];
    const ids = new Set();
    counts[section] = {expected: Number.isSafeInteger(entry?.expectedCount) ? entry.expectedCount : null, found: rows.length};
    keys.set(section, ids);
    records.set(section, rows);
    if (entry?.coverage !== 'complete' || !Array.isArray(entry.records)) issue(section, 'coverage_unverified');
    if (counts[section].expected !== rows.length) issue(section, 'count_mismatch');

    for (const [index, record] of rows.entries()) {
      if (!validId(record?.sourceId)) issue(section, 'missing_source_id', index + 1);
      else if (ids.has(record.sourceId)) issue(section, 'duplicate_source_id', index + 1);
      else ids.add(record.sourceId);
    }
  }

  for (const [section, rows] of records) {
    for (const [index, record] of rows.entries()) {
      const row = index + 1;
      const refs = Array.isArray(record?.refs) ? record.refs : [];
      if (record?.refs !== undefined && !Array.isArray(record.refs)) issue(section, 'invalid_references', row);
      if (candidateSections.has(section) && !refs.some(ref => ref?.section === 'candidates')) issue(section, 'missing_candidate_link', row);
      if (section === 'referrals' && !refs.some(ref => ref?.section === 'jobs' || ref?.section === 'clients')) {
        issue(section, 'missing_referral_destination', row);
      }
      for (const ref of refs) {
        if (!keys.get(ref?.section)?.has(ref?.sourceId)) issue(section, 'unresolved_reference', row);
      }
      if (section === 'documents' && !await verifyFile(record?.file, root)) issue(section, 'file_missing_or_changed', row);
    }
  }
  return {eligibleForDryRun: issues.length === 0, counts, issues};
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (process.argv.length !== 3) throw new Error('Usage: node scripts/check-migration-bundle.mjs <manifest.json>');
    const report = await checkMigrationBundle(process.argv[2]);
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
    process.exitCode = report.eligibleForDryRun ? 0 : 2;
  } catch {
    // Do not include paths, source identifiers or payload fragments in console output.
    process.stderr.write('Unable to read a version 1 migration manifest. Supply a local manifest.json file.\n');
    process.exitCode = 1;
  }
}
