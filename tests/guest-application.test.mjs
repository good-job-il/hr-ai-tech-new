import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {actAs,testDatabase} from './support/database.mjs';

test('Guest CV reaches the owning recruiter and joins the verified candidate account only with its receipt',async()=>{
  const pg=await testDatabase();
  try {
    const [recruiter,outside,candidate,unconfirmed,userAlreadyApplied]=Array.from({length:5},()=>randomUUID());
    const [org,otherOrg,job,closed,external]=Array.from({length:5},()=>randomUUID());
    const token=randomUUID();
    const email='guest@example.invalid';
    const pdf=Buffer.from('%PDF-1.7\nsynthetic test file').toString('base64');
    await pg.query("insert into auth.users(id,email,email_confirmed_at) values ($1,'owner@example.invalid',now()),($2,'outsider@example.invalid',now()),($3,$6,now()),($4,'unconfirmed@example.invalid',null),($5,'registered@example.invalid',now())",[recruiter,outside,candidate,unconfirmed,userAlreadyApplied,email]);
    await pg.query("insert into organizations(id,name) values ($1,'Test Employer A'),($2,'Test Employer B')",[org,otherOrg]);
    await pg.query("insert into memberships(organization_id,user_id,role) values ($1,$2,'org_admin'),($3,$4,'org_admin')",[org,recruiter,otherOrg,outside]);
    await pg.query("insert into jobs(id,organization_id,title,location,description,type,status,is_public) values ($1,$3,'Open role','Test city','Description','full-time','open',true),($2,$3,'Closed role','Test city','Description','full-time','closed',true)",[job,closed,org]);
    await pg.query("insert into automation_rules(organization_id,create_task_on_application) values ($1,true)",[org]);

    const submit=(vacancy=job,cv=pdf,address=email,id=token,isExternal=false)=>
      pg.query('select submit_guest_application($1,$2,$3,$4,$5) as id',[vacancy,isExternal,address,cv,id]);
    const claim=(id,receipt=token)=>pg.query('select claim_guest_application($1,$2) as claimed',[id,receipt]);
    const read=id=>pg.query('select read_guest_application_cv($1) as cv',[id]);

    await pg.exec('set role anon');
    await assert.rejects(submit(closed),/JOB_UNAVAILABLE/);
    await assert.rejects(submit(job,Buffer.from('wrong').toString('base64')),/INVALID_GUEST_CV/);
    await assert.rejects(submit(external,pdf,email,token,true),/JOB_UNAVAILABLE/);
    const id=(await submit(job,pdf,' GUEST@EXAMPLE.INVALID ')).rows[0].id;
    assert.equal((await submit()).rows[0].id,id);
    await assert.rejects(read(id),/permission denied/);
    await assert.rejects(claim(id),/permission denied/);
    await assert.rejects(pg.query('select * from guest_application_files'),/permission denied/);

    await actAs(pg,recruiter);
    assert.deepEqual((await pg.query('select candidate_id,guest_email,status from applications where id=$1',[id])).rows,[{candidate_id:null,guest_email:email,status:'submitted'}]);
    assert.equal((await read(id)).rows[0].cv,pdf);
    await pg.query("update applications set status='reviewing' where id=$1",[id]);
    const interview=(await pg.query("insert into interviews(application_id,starts_at) values ($1,now()+interval '1 day') returning id",[id])).rows[0].id;
    await pg.query('select cancel_interview($1)',[interview]);

    await actAs(pg,outside);
    assert.equal((await pg.query('select * from applications where id=$1',[id])).rows.length,0);
    assert.equal((await read(id)).rows[0].cv,null);
    assert.equal((await claim(id)).rows[0].claimed,false);

    await pg.exec('reset role;set role anon');
    const unconfirmedToken=randomUUID();
    const unconfirmedId=(await submit(job,pdf,'unconfirmed@example.invalid',unconfirmedToken)).rows[0].id;
    await actAs(pg,unconfirmed);
    assert.equal((await claim(unconfirmedId,unconfirmedToken)).rows[0].claimed,false);

    await actAs(pg,candidate);
    assert.equal((await read(id)).rows[0].cv,null);
    assert.equal((await claim(id,randomUUID())).rows[0].claimed,false);
    assert.equal((await claim(id)).rows[0].claimed,true);
    assert.equal((await claim(id)).rows[0].claimed,true);
    assert.equal((await read(id)).rows[0].cv,pdf);
    assert.deepEqual((await pg.query("select status from applications where id=$1 and candidate_id=auth.uid()",[id])).rows,[{status:'reviewing'}]);
    assert.deepEqual((await pg.query('select kind from application_activity where application_id=$1 order by kind',[id])).rows.map(row=>row.kind),['status_changed','submitted']);

    await actAs(pg,userAlreadyApplied);
    await pg.query("insert into applications(job_id,candidate_id,cover_letter) values ($1,auth.uid(),'Existing registered application')",[job]);
    assert.equal((await pg.query("select count(*)::int as count from applications")).rows[0].count,1);

    await pg.exec('reset role');
    assert.equal((await pg.query('select count(*)::int as count from recruitment_tasks where application_id=$1',[id])).rows[0].count,1);
    assert.equal((await pg.query('select count(*)::int as count from auth.users')).rows[0].count,5);
    await pg.query("update memberships set status='suspended' where organization_id=$1 and user_id=$2",[org,recruiter]);
    await actAs(pg,recruiter);
    assert.equal((await read(id)).rows[0].cv,null);
    await actAs(pg,candidate);
    assert.equal((await read(id)).rows[0].cv,pdf);
  } finally {await pg.close();}
});
