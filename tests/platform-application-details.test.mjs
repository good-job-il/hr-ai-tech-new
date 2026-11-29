import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {actAs,testDatabase} from './support/database.mjs';

test('platform application details match the counter and keep applicant contacts masked',async()=>{
 const pg=await testDatabase();
 try {
  const [admin,candidate,org,testOrg,job,testJob,external]=Array.from({length:7},()=>randomUUID());
  await pg.query(`insert into auth.users(id,email,raw_user_meta_data) values
    ($1,'admin@example.invalid','{}'),
    ($2,'candidate@example.invalid','{"account_type":"candidate","full_name":"Candidate Example","contact_phone":"+12025550101"}')`,[admin,candidate]);
  await pg.query('insert into public.platform_admins values ($1)',[admin]);
  await pg.query("insert into public.organizations(id,name,is_test) values ($1,'Example Employer',false),($2,'QA Employer',true)",[org,testOrg]);
  await pg.query(`insert into public.jobs(id,organization_id,title,location,description,type) values
    ($1,$3,'Internal job','Test city','Description','full-time'),($2,$4,'Hidden QA job','Test city','Description','full-time')`,[job,testJob,org,testOrg]);
  await pg.exec("insert into public.job_sources(id,company,career_url) values ('fixture','External Employer','https://example.invalid')");
  await pg.query(`insert into public.external_jobs(id,source_id,source_url,title,location,verified_at,verification_method)
    values ($1,'fixture','https://example.invalid/job','External job','Test city',now(),'public-browser')`,[external]);
  await pg.query(`insert into public.applications(job_id,external_job_id,candidate_id,guest_email,cover_letter,status,created_at,is_test) values
    ($1,null,$4,null,'Application','reviewing','2026-01-04',false),
    (null,$3,null,'guest@example.invalid','','submitted','2026-01-05',false),
    ($2,null,null,'test@example.invalid','','submitted','2026-01-06',false),
    ($1,null,null,'flagged@example.invalid','','submitted','2026-01-07',true)`,[job,testJob,external,candidate]);

  const details=(offset=0)=>pg.query('select * from public.platform_application_details($1)',[offset]);
  await pg.exec('set role anon');
  await assert.rejects(details(),{code:'42501'});
  await actAs(pg,candidate);
  await assert.rejects(details(),{code:'42501'});
  await actAs(pg,admin);
  const result=(await details()).rows;
  const count=(await pg.query("select (public.platform_overview()->>'applications')::integer as count")).rows[0].count;
  assert.equal(result.length,count);
  assert.deepEqual(result.map(({applicant_name,applicant_hint,is_guest,job_title,application_status})=>
    [applicant_name,applicant_hint,is_guest,job_title,application_status]),[
    ['','gu•••@ex•••',true,'External job','submitted'],
    ['Candidate Example','',false,'Internal job','reviewing']
  ]);
  assert.equal(result[0].submitted_at.toISOString(),'2026-01-05T00:00:00.000Z');
  assert.deepEqual((await details(1)).rows,[result[1]]);
  assert.deepEqual(Object.keys(result[0]),['applicant_name','applicant_hint','is_guest','job_title','submitted_at','application_status']);
  await pg.exec('reset role');
  assert.equal((await pg.query('select count(*)::int as count from public.applications')).rows[0].count,4);
 } finally {await pg.close();}
});
