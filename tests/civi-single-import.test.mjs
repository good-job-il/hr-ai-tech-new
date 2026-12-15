import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {strFromU8,strToU8,unzipSync,zipSync} from 'fflate';
import {inspectCiviPackage} from '../lib/civi-single-package.mjs';
import {brandCiviCv,civiDigest,civiDocument,jpegCiviDocument} from '../lib/civi-document-formats.mjs';
import {brandCandidateCv} from '../lib/candidate-cv-brand.mjs';
import {actAs,testDatabase} from './support/database.mjs';

test('checks a one-candidate package and retains editable text in a branded Word copy',async()=>{
  const content = Buffer.from('שם המועמד\nניסיון מקצועי & פרטים');
  const file = {path:'original.txt',bytes:content.length,sha256:civiDigest(content)};
  const complete = records=>({coverage:'complete',expectedCount:records.length,records});
  const manifest = {version:1,provider:'Civi',sourceInstance:'goodjob',originals:[file],sections:{
    candidates:complete([{sourceId:'123',fullName:'Fixture Name',email:'fixture@example.invalid'}]),
    staff:complete([]),clients:complete([]),jobs:complete([]),
    referrals:complete([]),events:complete([]),workHistory:complete([]),
    documents:complete([{sourceId:'file-1',refs:[{section:'candidates',sourceId:'123'}],
      primaryCv:true,label:'Original',file}]),
  }};
  const verify = async entry=>entry.path===file.path && entry.sha256===file.sha256;
  const pdfBytes = jpegCiviDocument(Buffer.from('ffd8ffc0000b080001000101011100ffd9','hex'));
  const pdf = {path:'original.pdf',bytes:pdfBytes.length,sha256:civiDigest(pdfBytes)};
  const pdfManifest = {...manifest,originals:[pdf],sections:{...manifest.sections,
    documents:complete([{...manifest.sections.documents.records[0],file:pdf}]),
  }};
  const accepted = await inspectCiviPackage(pdfManifest,async entry=>entry.sha256===civiDigest(pdfBytes));
  assert.equal(accepted.files[0].extension,'pdf');
  assert.equal(civiDigest(civiDocument(pdfBytes,'pdf').bytes),pdf.sha256);
  assert.equal((await inspectCiviPackage(manifest,verify)).counts.documents,1);
  await assert.rejects(inspectCiviPackage(manifest,async()=>false),/invalid_package/);
  await assert.rejects(inspectCiviPackage({...manifest,sections:{
    ...manifest.sections,candidates:complete([...manifest.sections.candidates.records,{sourceId:'124'}]),
  }},verify),/invalid_package/);
  const logo = await readFile(new URL('../public/brand-hr-v1.png',import.meta.url));
  const generated = brandCiviCv(content,'txt',logo);
  assert.deepEqual(generated,brandCiviCv(content,'txt',logo));
  const parts = unzipSync(generated);
  const doc = strFromU8(parts['word/document.xml']);
  assert.match(doc,/ניסיון מקצועי &amp; פרטים/);
  assert.doesNotMatch(doc,/מגלים כישרון בין השורות/);
  assert.match(doc,/<w:footerReference w:type="default" r:id="brandFooter"\/>/);
  assert.doesNotMatch(doc,/<w:titlePg/);
  const footer = strFromU8(parts['word/footer1.xml']);
  assert.match(footer,/<w:bidiVisual w:val="0"\/>/);
  assert.match(footer,/<w:jc w:val="right"\/>[\s\S]*?<w:rtl\/>[\s\S]*?מגלים כישרון בין השורות/);
  assert.ok(footer.indexOf('r:embed="brandImage"')<footer.indexOf('מגלים כישרון בין השורות'));
  assert.match(doc,/w:pgBorders/);
  assert.match(strFromU8(parts['word/_rels/document.xml.rels']),/Type="[^"]+\/footer" Target="footer1.xml"/);
  assert.match(strFromU8(parts['word/_rels/footer1.xml.rels']),/https:\/\/www\.hr-ai\.tech\//);
  assert.deepEqual(brandCiviCv(generated,'docx',logo).length>0,true);
  const originalWithLogo = zipSync({
    ...parts,
    'word/media/source-employer-logo.png': strToU8('test fixture'),
  });
  for (const output of [brandCiviCv(originalWithLogo,'docx',logo),brandCandidateCv(['QA CV','Inventory control'],logo)]) {
    const files = unzipSync(output);
    assert.deepEqual(Object.keys(files).filter(path=>path.startsWith('word/media/')),['word/media/hr-ai.png']);
    assert.deepEqual(Buffer.from(files['word/media/hr-ai.png']),logo);
  }
});

test('same package creates one scoped card, historical events and file links once',async()=>{
  const db = await testDatabase();
  const org = '9ebb58cd-1ebb-41bd-9b6f-07883551cac9';
  const [owner, outsider, candidate] = Array.from({length:3},randomUUID);
  const candidateEmail='example-civi-import@example.invalid';
  const first=[org,owner,'777','a'.repeat(64),'Fixture Candidate',candidateEmail,'',candidate];
  const event={key:'civi-package:event:e1',kind:'Civi event',occurred_at:'2026-11-30T12:00:00+02:00',body:'historical detail'};
  const referral={...event,key:'civi-package:referral:r1',kind:'Civi referral',job_label:'Fixture job'};
  const files=[{path:`${org}/${candidate}/civi-${'1'.repeat(64)}.pdf`,label:'Original.pdf'}];
  const plan = parameters => db.query('select public.plan_civi_candidate_import($1,$2,$3,$4,$5,$6,$7,$8) as result',parameters).then(r=>r.rows[0].result);
  const finish = () => db.query('select public.finish_civi_candidate_import($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb) as result',
    [org,owner,'777','a'.repeat(64),'Fixture Candidate',candidateEmail,'','',candidate,candidate,JSON.stringify([event,referral]),JSON.stringify(files)]).then(r=>r.rows[0].result);
  try {
    await db.query('insert into auth.users(id,email) values($1,\'operator@example.invalid\'),($2,\'outsider@example.invalid\')',[owner,outsider]);
    await db.query("insert into public.organizations(id,name,kind) values($1,'Private organization','agency')",[org]);
    await db.query("insert into public.memberships(organization_id,user_id,role,status) values($1,$2,'org_admin','active')",[org,owner]);
    await assert.rejects(plan([org,outsider,...first.slice(2)]),/CIVI_NOT_PERMITTED/);
    assert.deepEqual(await plan(first),{candidate,replayed:false,existing:false});
    await assert.rejects(finish(),/CIVI_DOCUMENT_NOT_STORED/);
    assert.equal((await db.query('select count(*)::int as n from public.candidates where id=$1',[candidate])).rows[0].n,0);
    for (const file of files) await db.query("insert into storage.objects(bucket_id,name) values('organization-cvs',$1)",[file.path]);
    assert.deepEqual(await finish(),{candidate,replayed:false,events:2,documents:1});
    assert.deepEqual(await finish(),{candidate,replayed:true,events:0,documents:0});
    await assert.rejects(plan([...first.slice(0,3),'b'.repeat(64),...first.slice(4)]),/CIVI_CHANGED_SNAPSHOT/);
    assert.equal((await db.query('select count(*)::int as n from public.candidate_placements')).rows[0].n,0);
    await actAs(db,owner);
    assert.equal((await db.query('select public.read_organization_candidate($1)->>\'id\' as id',[candidate])).rows[0].id,candidate);
    await assert.rejects(plan(first),/permission denied/);
    await actAs(db,outsider);
    assert.equal((await db.query('select public.read_organization_candidate($1) as card',[candidate])).rows[0].card,null);
  } finally { await db.close(); }
});
