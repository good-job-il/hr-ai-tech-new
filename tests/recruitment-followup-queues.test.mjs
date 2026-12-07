import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {actAs,testDatabase} from './support/database.mjs';

test('follow-up queues count and page only accessible due actions, using the Jerusalem work date',async()=>{
  const db=await testDatabase();
  const [org,otherOrg,owner,staff,viewer,outsider,applicant,candidate,job,otherJob,application,assignment,withdrawn,foreign,hidden,future,empty]=Array.from({length:17},randomUUID);
  const queue=async(bucket='summary',page=0)=>(await db.query('select public.recruitment_followup_queue($1,$2,$3) as queue',[org,bucket,page])).rows[0].queue;
  const date="(now() at time zone 'Asia/Jerusalem')::date";
  try{
    await db.query("insert into auth.users(id,email) select u,u::text||'@example.invalid' from unnest($1::uuid[]) u",[[owner,staff,viewer,outsider,applicant]]);
    await db.query("insert into public.organizations(id,name,kind) values($1,'Home QA','agency'),($2,'Outside QA','agency')",[org,otherOrg]);
    await db.query("insert into public.memberships(organization_id,user_id,role) values($1,$2,'org_admin'),($1,$3,'recruitment_coordinator'),($1,$4,'viewer'),($5,$6,'org_admin')",[org,owner,staff,viewer,otherOrg,outsider]);
    await db.query("insert into public.jobs(id,organization_id,title,location,description,type) values($1,$2,'Home vacancy','QA','QA','full-time'),($3,$4,'Outside vacancy','QA','QA','full-time')",[job,org,otherJob,otherOrg]);
    await db.query("insert into public.candidates(id,organization_id,created_by,owner_id,full_name,email,visibility) values($1,$2,$3,$3,'Pool candidate','pool@example.invalid','shared')",[candidate,org,staff]);
    await db.query('insert into public.candidate_placements(id,organization_id,candidate_id,job_id,created_by) values($1,$2,$3,$4,$5)',[assignment,org,candidate,job,staff]);
    await db.query("insert into public.applications(id,job_id,candidate_id,handler_id,cover_letter) values($1,$2,$3,$4,'QA')",[application,job,applicant,staff]);
    for(const [id,vacancy,status,handler] of [[withdrawn,job,'withdrawn',staff],[foreign,otherJob,'submitted',outsider],[hidden,job,'submitted',owner],[future,job,'submitted',staff],[empty,job,'submitted',staff]]){
      await db.query("insert into public.applications(id,job_id,guest_email,handler_id,status,cover_letter) values($1,$2,$5,$3,$4,'QA')",[id,vacancy,handler,status,id+'@example.invalid']);
    }
    await db.query(`insert into public.recruitment_followups(application_id,next_action,due_date) values
      ($1,'Review today',${date}),($2,'Withdrawn',${date}),($3,'Outside',${date}),
      ($4,'Hidden from coordinator',${date}),($5,'Future',${date}+1),($6,'',${date})`,[application,withdrawn,foreign,hidden,future,empty]);
    await db.query(`insert into public.recruitment_followups(placement_id,next_action,due_date) values($1,'Call candidate',${date}-1)`,[assignment]);
    await db.query(`with extras as (
      insert into public.applications(job_id,guest_email,handler_id,cover_letter)
      select $1,gen_random_uuid()::text||'@example.invalid',$2,'QA' from generate_series(1,20) returning id
    ) insert into public.recruitment_followups(application_id,next_action,due_date)
      select id,'Check later',${date}-2 from extras`,[job,staff]);

    await actAs(db,staff);
    assert.deepEqual(await queue(),{today:1,overdue:21,page:0,items:[]});
    const today=await queue('today');
    assert.equal(today.items[0].record_id,application);
    assert.equal(today.items[0].job_id,job);
    assert.equal(today.items[0].manual,false);
    assert.equal((await queue('overdue',0)).items.length,20);
    const last=await queue('overdue',100);
    assert.equal(last.page,1);
    assert.deepEqual(last.items.map(({record_id,manual,candidate_name})=>({record_id,manual,candidate_name})),
      [{record_id:assignment,manual:true,candidate_name:'Pool candidate'}]);
    await actAs(db,owner);
    assert.equal((await queue('today')).today,2);
    await actAs(db,viewer);
    assert.deepEqual(await queue('today'),{today:0,overdue:0,page:0,items:[]});
    await actAs(db,outsider);
    await assert.rejects(queue('overdue'),{code:'42501'});
    await actAs(db,applicant);
    await assert.rejects(queue('today'),{code:'42501'});
  }finally{await db.close();}
});
