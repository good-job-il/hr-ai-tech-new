import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {GOOD_JOB_ORG, MAX_CV_BYTES, receiveGoodJobCandidate} from '../lib/good-job-intake.mjs';
import {actAs, testDatabase} from './support/database.mjs';

const token = 'ab'.repeat(32);
const digest = createHash('sha256').update(token).digest('hex');
function request(id, email, {cv, authorization = token, extra = false, region = 'השרון'} = {}) {
  const body = new FormData();
  for (const [key, value] of Object.entries({full_name:'מועמד פיקטיבי', email, desired_work_field:'לוגיסטיקה', desired_work_region:region})) {
    body.set(key, value);
  }
  if (cv) body.set('cv', cv, 'synthetic.pdf');
  if (extra) body.set('job_id', randomUUID());
  return new Request('https://example.invalid/intake', {method:'POST', headers:{Authorization:`Bearer ${authorization}`, 'Idempotency-Key':id}, body});
}

test('private website intake persists preferences with and without a CV and keeps existing cards intact', async () => {
  const db = await testDatabase();
  const [actor, outsider, otherOrg, without, withCv] = Array.from({length:5}, randomUUID);
  const pdfBytes = '%PDF-1.4\n% Synthetic candidate CV test\n%%EOF\n';
  const cv = new Blob([pdfBytes], {type:'application/pdf'});
  try {
    await db.query("insert into auth.users(id,email) select id,id::text||'@example.invalid' from unnest($1::uuid[]) id",[[actor,outsider]]);
    await db.query("insert into public.organizations(id,name,kind) values ($1,'Intake QA','agency'),($2,'Outside QA','employer')",[GOOD_JOB_ORG,otherOrg]);
    await db.query("insert into public.memberships(organization_id,user_id,role) values ($1,$2,'org_admin'),($3,$4,'org_admin')",[GOOD_JOB_ORG,actor,otherOrg,outsider]);
    await db.query("insert into public.good_job_intake_config(integration,token_digest,intake_actor,organization_id) values ('good-job.co.il',$1,$2,$3)",[digest,actor,GOOD_JOB_ORG]);

    const invoke = (record, path = null, label = null) => db.query(
      'select public.submit_good_job_candidate($1,$2,$3,$4,$5,$6,$7,$8,$9) as result',
      [record.submission,record.digest,record.candidate_name,record.candidate_email,record.work_field,record.work_region,record.fingerprint,path,label]);
    const send = async input => {
      let failure;
      const response = await receiveGoodJobCandidate(input, {async authorize(proposed) {
        await db.exec('set role service_role');
        try { return (await db.query('select public.authorize_good_job_intake($1) as ok',[proposed])).rows[0].ok; }
        finally { await db.exec('reset role'); }
      }, async persist(record, attachment) {
      let path = null;
      if (attachment) {
        assert.equal(attachment.bytes.toString(),pdfBytes);
        path = `${GOOD_JOB_ORG}/${record.submission}/intake-${randomUUID()}.pdf`;
        await db.query("insert into storage.objects(bucket_id,name) values('organization-cvs',$1)",[path]);
      }
      await db.exec('set role service_role');
      try { return (await invoke(record,path,attachment?.label)).rows[0].result; }
      catch (error) { failure = error; throw error; }
      finally { await db.exec('reset role'); }
      }});
      if (failure) throw failure;
      return response;
    };

    assert.equal((await send(request(without,'no-cv@example.invalid'))).status,201);
    assert.equal((await send(request(withCv,'with-cv@example.invalid',{cv}))).status,201);
    assert.equal((await send(request(without,'no-cv@example.invalid'))).status,200);
    assert.equal((await send(request(without,'no-cv@example.invalid',{region:'הצפון'}))).status,409);
    assert.equal((await send(request(randomUUID(),'NO-CV@example.invalid',{region:'הדרום'}))).status,200);
    assert.equal((await send(request(randomUUID(),'bad@example.invalid',{authorization:'wrong'}))).status,401);
    assert.equal((await send(request(randomUUID(),'bad@example.invalid',{authorization:'ce'.repeat(32)}))).status,401);
    assert.equal((await send(request(randomUUID(),'bad@example.invalid',{extra:true}))).status,400);
    assert.equal((await send(request(randomUUID(),'bad@example.invalid',{cv:new Blob(['fake pdf'])}))).status,415);
    assert.equal((await send(request(randomUUID(),'bad@example.invalid',{cv:new Blob([Buffer.alloc(MAX_CV_BYTES+1)])}))).status,413);
    assert.deepEqual((await db.query('select candidate_id,label from public.candidate_documents')).rows,[{candidate_id:withCv,label:'synthetic.pdf'}]);
    assert.equal((await db.query('select count(*)::int as n from public.candidate_placements')).rows[0].n,0);
    assert.equal((await db.query('select count(*)::int as n from public.applications')).rows[0].n,0);

    await actAs(db,actor);
    for (const id of [without,withCv]) {
      const card = (await db.query('select public.read_organization_candidate($1) as card',[id])).rows[0].card;
      assert.equal(card.desired_work_field,'לוגיסטיקה');
      assert.equal(card.desired_work_region,'השרון');
      assert.equal(card.region,'');
    }
    const search = async (fn, org) => (await db.query(`select public.${fn}($1,'{}',0) as result`,[org])).rows[0].result;
    assert.equal((await search('search_workspace_candidate_pool',GOOD_JOB_ORG)).count,2);
    assert.equal((await search('search_candidate_pool',GOOD_JOB_ORG)).count,0);
    const doc = (await db.query('select id from public.candidate_documents')).rows[0].id;
    assert.match((await db.query('select public.candidate_document_download($1) as path',[doc])).rows[0].path, /\.pdf$/);

    await actAs(db,outsider);
    assert.equal((await db.query('select public.read_organization_candidate($1) as card',[withCv])).rows[0].card,null);
    assert.equal((await db.query('select count(*)::int as n from public.candidate_documents')).rows[0].n,0);
    assert.equal((await search('search_workspace_candidate_pool',otherOrg)).count,0);
    await assert.rejects(invoke({digest}), {code:'42501'});
  } finally { await db.close(); }
});
