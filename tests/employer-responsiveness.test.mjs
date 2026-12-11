import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {actAs,testDatabase} from './support/database.mjs';

test('employer responsiveness exposes only eligible, measured employer replies',async()=>{
  const db=await testDatabase();
  const read=async job=>(await db.query('select employer_responsiveness($1) as value',[job])).rows[0].value;
  const user=async()=>{
    const id=randomUUID();
    await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,($1::uuid)::text||'@example.invalid',now())",[id]);
    return id;
  };
  try {
    const employer=await user();
    const subscriber=await user();
    const free=await user();
    const expired=await user();
    const outsider=await user();
    await db.query("insert into candidate_match_subscriptions values ($1,now()-interval '2 days',now()+interval '1 day'),($2,now()-interval '2 days',now()-interval '1 day'),($3,now()-interval '2 days',now()+interval '1 day')",[subscriber,expired,employer]);
    await actAs(db,employer);
    const org=(await db.query("select create_organization('Responsiveness QA','employer') as id")).rows[0].id;
    const job=async isPublic=>(await db.query("insert into jobs(organization_id,title,location,type,description,is_public) values($1,'QA role','Holon','full-time','QA role',$2) returning id",[org,isPublic])).rows[0].id;
    const vacancy=await job(true);
    const second=await job(true);
    const hidden=await job(false);
    await db.exec('reset role');
    await db.query("update jobs set status='closed' where id=$1",[second]);

    async function application({role=vacancy,test=false,age=30,guest=false}={}) {
      const applicant=guest?null:await user();
      if (applicant) {
        await actAs(db,applicant);
        await db.query("select save_my_contact_phone('0501122334')");
        await db.exec('reset role');
      }
      const id=(await db.query("insert into applications(job_id,candidate_id,cover_letter,created_at,is_test,guest_email) values($1,$2,'QA',now()-$3::int*interval '1 day',$4,$5) returning id",
        [role,applicant,age,test,guest?'qa-guest@example.invalid':null])).rows[0].id;
      return {id,applicant};
    }
    const reply=async(a,author,days,body='Thanks for applying. Let’s schedule an interview.')=>
      db.query("insert into application_messages(application_id,author_id,body,created_at) select id,$2,$4,created_at+$3::int*interval '1 day' from applications where id=$1",[a.id,author,days,body]);

    for (let i=0;i<9;i++) {
      const a=await application({role:i===0?second:vacancy});
      if (i<4) await reply(a,employer,[1,2,2,7][i],i===0?'We decided not to continue with your application.':undefined);
      if (i===1) await reply(a,employer,8);
      if (i===4) await reply(a,a.applicant,1,'Any updates?');
      if (i===5) await reply(a,outsider,1);
    }
    for (const excluded of [{test:true},{age:91},{role:hidden},{guest:true}]) {
      const a=await application(excluded);
      await reply(a,employer,1);
    }
    await actAs(db,subscriber);
    const insufficient=await read(vacancy);
    assert.deepEqual(Object.keys(insufficient).sort(),['status','valid_until']);
    assert.equal(insufficient.status,'insufficient_data');
    await db.exec('reset role');
    await application();

    await actAs(db,subscriber);
    const {valid_until,...result}=await read(vacancy);
    assert.ok(Date.parse(valid_until)>Date.now());
    assert.deepEqual(result,{status:'ready',sample_size:10,response_rate:40,median_response_seconds:172800});
    for (const role of [hidden,second,randomUUID()]) assert.equal(await read(role),null);
    for (const id of [free,expired,employer]) {
      await actAs(db,id);
      assert.equal(await read(vacancy),null);
    }
    await db.exec('reset role;set role anon');
    await assert.rejects(read(vacancy),/permission denied/);
  } finally {
    await db.close();
  }
});
