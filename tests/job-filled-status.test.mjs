import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {actAs, testDatabase} from './support/database.mjs';

test('agency and employer can mark a job filled, stop submissions, and retain history', async () => {
  const pg = await testDatabase();
  const [admin, candidate, agency, employer, agencyJob, employerJob, previous] = Array.from({length: 7}, () => randomUUID());
  try {
    await pg.query("insert into auth.users(id,email) values ($1,'staff@example.invalid'),($2,'candidate@example.invalid')", [admin, candidate]);
    await pg.query("insert into public.organizations(id,name,kind) values ($1,'Agency','agency'),($2,'Employer','employer')", [agency, employer]);
    await pg.query("insert into public.memberships(organization_id,user_id,role) values ($1,$3,'org_admin'),($2,$3,'org_admin')", [agency, employer, admin]);
    await pg.query(`insert into public.jobs(id,organization_id,title,location,description,type,is_public) values
      ($1,$3,'Agency role','City','Description','full-time',true),($2,$4,'Employer role','City','Description','full-time',true)`, [agencyJob, employerJob, agency, employer]);
    await pg.query("insert into public.applications(id,job_id,guest_email,cover_letter) values ($1,$2,'previous@example.invalid','')", [previous, agencyJob]);
    await actAs(pg, candidate);
    const attempted = await pg.query("update public.jobs set status='closed',closure_reason='filled' where id=$1 returning id", [agencyJob]);
    assert.equal(attempted.rows.length, 0);
    await actAs(pg, admin);
    const result = await pg.query("update public.jobs set status='closed',closure_reason='filled' where id in ($1,$2) returning closure_reason", [agencyJob, employerJob]);
    assert.equal(result.rows.length, 2);
    assert.ok(result.rows.every(row => row.closure_reason === 'filled'));
    assert.equal((await pg.query('select id from public.applications where id=$1', [previous])).rows.length, 1);

    await pg.exec("reset role; select set_config('request.jwt.claim.sub','',false); set role anon");
    assert.equal((await pg.query('select id from public.jobs where id in ($1,$2)', [agencyJob, employerJob])).rows.length, 0);
    const pdf = Buffer.from('%PDF-test fixture').toString('base64');
    await assert.rejects(pg.query("select public.submit_guest_application($1,false,'new@example.invalid',$2,$3)", [agencyJob, pdf, randomUUID()]), /JOB_UNAVAILABLE/);
    await actAs(pg, candidate);
    await assert.rejects(pg.query("insert into public.applications(job_id,candidate_id,cover_letter) values ($1,$2,'Test')", [employerJob, candidate]), {code:'42501'});
    await actAs(pg, admin);
    assert.deepEqual((await pg.query("update public.jobs set status='open' where id=$1 returning status,closure_reason", [agencyJob])).rows,
      [{status:'open', closure_reason:null}]);
    await pg.exec("reset role; select set_config('request.jwt.claim.sub','',false); set role anon");
    assert.equal((await pg.query('select id from public.jobs where id=$1', [agencyJob])).rows.length, 1);
  } finally {
    await pg.close();
  }
});
