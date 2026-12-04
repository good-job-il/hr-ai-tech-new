import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {actAs, testDatabase} from './support/database.mjs';

test('only the designated owner can remove a scoped test application and its guest CV', async () => {
  const pg = await testDatabase();
  const [owner, otherAdmin, candidate, org, otherOrg, job, otherJob, testApplication, realApplication, otherApplication] =
    Array.from({length: 10}, () => randomUUID());
  const scalar = async (sql, params = []) => Object.values((await pg.query(sql, params)).rows[0])[0];
  const canDelete = id => scalar('select public.can_delete_test_application($1)', [id]);
  const remove = id => pg.query('select public.delete_test_application($1)', [id]);
  try {
    await pg.query(`insert into auth.users(id,email) values
      ($1,'owner@example.invalid'),($2,'admin@example.invalid'),($3,'candidate@example.invalid')`, [owner, otherAdmin, candidate]);
    await pg.query('insert into public.platform_admins values ($1),($2)', [owner, otherAdmin]);
    await pg.query("insert into public.organizations(id,name) values ($1,'Example'),($2,'Other example')", [org, otherOrg]);
    await pg.query("insert into public.memberships(organization_id,user_id,role) values ($1,$2,'owner'),($1,$3,'admin')", [org, owner, otherAdmin]);
    await pg.query(`insert into public.jobs(id,organization_id,title,location,description,type) values
      ($1,$3,'Test job','Test city','Description','full-time'),($2,$4,'Other job','Test city','Description','full-time')`, [job, otherJob, org, otherOrg]);
    await pg.query(`insert into public.applications(id,job_id,candidate_id,guest_email,cover_letter,is_test) values
      ($1,$4,$6,'test@example.invalid','',true),($2,$4,null,'real@example.invalid','',false),
      ($3,$5,null,'other@example.invalid','',true)`, [testApplication, realApplication, otherApplication, job, otherJob, candidate]);
    await pg.query("insert into public.guest_application_files values ($1,decode(repeat('01',32),'hex'),convert_to('%PDF-fixture','UTF8'))", [testApplication]);
    await pg.query("insert into public.application_internal_notes(application_id,author_id,body) values($1,$2,'Test note')", [testApplication, owner]);
    await actAs(pg, owner);
    assert.equal(await canDelete(testApplication), false);
    await assert.rejects(remove(testApplication), {code: '42501'});

    await pg.exec('reset role');
    await pg.query('insert into public.test_application_cleanup_owner(user_id) values ($1)', [owner]);
    await actAs(pg, otherAdmin);
    assert.equal(await canDelete(testApplication), false);
    await assert.rejects(remove(testApplication), {code: '42501'});
    await actAs(pg, candidate);
    await assert.rejects(remove(testApplication), {code: '42501'});
    await actAs(pg, owner);
    assert.equal(await canDelete(testApplication), true);
    await assert.rejects(remove(realApplication), {code: '42501'});
    await assert.rejects(remove(otherApplication), {code: '42501'});
    await remove(testApplication);
    assert.equal(await canDelete(testApplication), false);
    await assert.rejects(remove(testApplication), {code: '42501'});
    await pg.exec('reset role');
    assert.equal(await scalar('select count(*)::int from public.applications'), 2);
    assert.equal(await scalar('select count(*)::int from public.guest_application_files'), 0);
    assert.equal(await scalar('select count(*)::int from public.application_internal_notes'), 0);
    assert.equal(await scalar('select count(*)::int from auth.users where id=$1', [candidate]), 1);
    assert.equal(await scalar("select count(*)::int from public.management_audit where actor_id=$1 and entity_id=$2 and action='test_application_deleted'", [owner, testApplication]), 1);
  } finally {
    await pg.close();
  }
});
