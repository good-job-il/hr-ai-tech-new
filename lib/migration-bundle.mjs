const sections = ['candidates', 'staff', 'clients', 'jobs', 'referrals', 'events', 'workHistory', 'documents'];
const candidateSections = new Set(['referrals', 'events', 'workHistory', 'documents']);
export const validId = value => typeof value === 'string' && value.length > 0 && value === value.trim();

export async function validateMigrationBundle(manifest, verifyFile) {
  if (manifest?.version !== 1 || !validId(manifest.provider) || !validId(manifest.sourceInstance)) {
    throw new Error('Expected a version 1 manifest with provider and sourceInstance');
  }
  const issues = [];
  const counts = {};
  const keys = new Map();
  const records = new Map();
  const issue = (section, code, row) => issues.push(row === undefined ? {section, code} : {section, code, row});

  if (!Array.isArray(manifest.originals) || manifest.originals.length === 0) {
    issue('originals', 'missing_original_export');
  } else {
    for (const [index, file] of manifest.originals.entries()) {
      if (!await verifyFile(file)) issue('originals', 'file_missing_or_changed', index + 1);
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
      if (section === 'documents' && !await verifyFile(record?.file)) issue(section, 'file_missing_or_changed', row);
    }
  }
  return {eligibleForDryRun: issues.length === 0, counts, issues};
}
