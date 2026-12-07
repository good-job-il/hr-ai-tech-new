import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {actAs,testDatabase} from './support/database.mjs';

test('Team views are shared within an organization and reports use scoped records',async()=>{
  const db=await testDatabase();
  const [org,other,admin,employee,outsider,applicant,candidate,job,foreignJob,emptyJob,view]=Array.from({length:11},randomUUID);
  const report=async (organization=org,position=null)=>(await db.query(
    'select * from public.recruitment_source_stage_report($1,$2)',[organization,position]
  )).rows;
  try {
    await db.query("insert into auth.users(id,email) select u,u::text||'@example.invalid' from unnest($1::uuid[]) u",[[admin,employee,outsider,applicant]]);
    await db.query("insert into public.organizations(id,name,kind) values($1,'QA A','agency'),($2,'QA B','agency')",[org,other]);
    await db.query("insert into public.memberships(organization_id,user_id,role) values($1,$2,'org_admin'),($1,$3,'recruitment_coordinator'),($4,$5,'org_admin')",[org,admin,employee,other,outsider]);
    await db.query("insert into public.jobs(id,organization_id,title,location,description,type) values($1,$2,'QA job','QA','QA','full-time'),($3,$4,'Outside job','QA','QA','full-time'),($5,$2,'Empty job','QA','QA','full-time')",[job,org,foreignJob,other,emptyJob]);
    await db.query("insert into public.applications(job_id,candidate_id,cover_letter,status) values($1,$2,'QA','submitted'),($3,$2,'QA','interview')",[job,applicant,foreignJob]);
    await db.query("insert into public.candidates(id,organization_id,created_by,owner_id,full_name,email,visibility) values($1,$2,$3,$3,'QA pool entry','qa-pool@example.invalid','shared')",[candidate,org,admin]);
    await db.query("insert into public.candidate_placements(organization_id,candidate_id,job_id,created_by,source,status) values($1,$2,$3,$4,' QA referral ','interview')",[org,candidate,job,admin]);
    await actAs(db,admin);
    await db.query("insert into public.recruitment_team_views(id,organization_id,name,stage,rank_by_match,columns) values($1,$2,'Screening','reviewing',true,array['applicant','stage','received'])",[view,org]);
    await assert.rejects(db.query("insert into public.recruitment_team_views(organization_id,name,columns) values($1,'screening',array['applicant'])",[org]),{code:'23505'});
    await assert.rejects(db.query("update public.recruitment_team_views set columns=array['source'] where id=$1",[view]),{code:'23514'});
    const expected=[
      {source_kind:'recorded',source_name:'QA referral',stage:'interview',total:1},
      {source_kind:'website',source_name:'',stage:'submitted',total:1},
    ];
    assert.deepEqual(await report(),expected);
    assert.deepEqual(await report(org,job),expected);
    assert.deepEqual(await report(org,emptyJob),[]);
    assert.deepEqual(await report(org,foreignJob),[]);
    await actAs(db,employee);
    const read=await db.query('select stage,rank_by_match,columns from public.recruitment_team_views where id=$1',[view]);
    assert.deepEqual(read.rows,[{stage:'reviewing',rank_by_match:true,columns:['applicant','stage','received']}]);
    assert.equal((await db.query("update public.recruitment_team_views set name='Other' where id=$1 returning id",[view])).rows.length,0);
    await assert.rejects(db.query("insert into public.recruitment_team_views(organization_id,name,columns) values($1,'Other',array['applicant'])",[org]),{code:'42501'});
    await assert.rejects(report(),{code:'42501'});
    await actAs(db,outsider);
    assert.deepEqual((await db.query('select id from public.recruitment_team_views where id=$1',[view])).rows,[]);
    await assert.rejects(report(),{code:'42501'});
    assert.deepEqual(await report(other),[{source_kind:'website',source_name:'',stage:'interview',total:1}]);
  } finally {await db.close();}
});
