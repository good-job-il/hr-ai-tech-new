import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir, mkdtemp, rmdir, unlink, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {checkMigrationBundle} from '../scripts/check-migration-bundle.mjs';

test('Migration preflight checks completeness, source links and exact document bytes without uploading', async t => {
  const root = await mkdtemp(join(tmpdir(), 'hr-ai-migration-'));
  const bundle = join(root, 'export');
  await mkdir(bundle);
  t.after(async () => {
    for (const file of ['source.csv','resume.pdf','manifest.json']) await unlink(join(bundle,file)).catch(() => {});
    await unlink(join(root,'outside.pdf')).catch(() => {});
    await rmdir(bundle);
    await rmdir(root);
  });
  const stored = async (path, content) => {
    const buffer = Buffer.from(content);
    await writeFile(join(bundle,path), buffer);
    return {path, bytes: buffer.length, sha256: createHash('sha256').update(buffer).digest('hex')};
  };
  const original = await stored('source.csv', 'synthetic export');
  const document = await stored('resume.pdf', 'synthetic document');
  const section = records => ({coverage:'complete', expectedCount:records.length, records});
  const candidate = {section:'candidates',sourceId:'candidate-1'};
  const job = {section:'jobs',sourceId:'job-1'};
  const makeManifest = provider => ({
    version:1, provider, sourceInstance:'sample-tenant', originals:[original],
    sections:{
      candidates:section([{sourceId:'candidate-1'}]), staff:section([]), clients:section([]),
      jobs:section([{sourceId:'job-1'}]),
      referrals:section([{sourceId:'referral-1',refs:[candidate,job]}]),
      events:section([{sourceId:'event-1',refs:[candidate]}]),
      workHistory:section([{sourceId:'experience-1',refs:[candidate]}]),
      documents:section([{sourceId:'document-1',refs:[candidate],file:document}]),
    },
  });
  const manifestPath = join(bundle,'manifest.json');
  const check = async manifest => {
    await writeFile(manifestPath, JSON.stringify(manifest));
    return checkMigrationBundle(manifestPath);
  };

  for (const provider of ['Civi','Nilosoft','Adam Total','other ATS']) {
    assert.equal((await check(makeManifest(provider))).eligibleForDryRun,true);
  }

  const broken = makeManifest('Civi');
  broken.sections.staff.coverage='partial';
  broken.sections.events.records.push({sourceId:'event-1',refs:[candidate]});
  broken.sections.referrals.records[0].refs=[candidate,{...job, sourceId:'missing'}];
  await writeFile(join(bundle,'resume.pdf'),'synthetic documen!');
  const report = await check(broken);
  assert.equal(report.eligibleForDryRun,false);
  assert.deepEqual(report.issues.map(issue=>issue.code).sort(),[
    'count_mismatch','coverage_unverified','duplicate_source_id','file_missing_or_changed','unresolved_reference'].sort());
  assert.ok(!JSON.stringify(report).includes('candidate-1'));

  await t.test('the file checker rejects a valid hash for a path outside the export folder',async()=>{
    const outside = Buffer.from('different tenant');
    await writeFile(join(root, 'outside.pdf'), outside);
    const manifest = makeManifest('Nilosoft');
    manifest.sections.documents.records[0].file = {
      path:'../outside.pdf',bytes:outside.length,sha256:createHash('sha256').update(outside).digest('hex'),
    };
    assert.deepEqual((await check(manifest)).issues,[{section:'documents',code:'file_missing_or_changed',row:1}]);
  });
});
