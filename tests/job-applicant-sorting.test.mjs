import assert from 'node:assert/strict';
import {test} from 'node:test';
import {sortJobApplicants} from '../lib/candidate-job-search.mjs';
import {testDatabase,actAs} from './support/database.mjs';

test('all three sorts include guests, later stages and manual assignments',()=>{
  const rows=[
    {id:'guest',created_at:'2026-12-09T09:00:00Z'},
    {id:'person',created_at:'2026-12-07T09:00:00Z'},
    {id:'manual',manual:true,created_at:'2026-12-08T09:00:00Z'},
    {id:'no-match',created_at:'2026-12-06T09:00:00Z'},
  ];
  const coverage={'application:guest':{percentage:null},'application:person':{percentage:100},
    'placement:manual':{percentage:50},'application:no-match':{percentage:0}};
  assert.deepEqual(sortJobApplicants(rows,'match',coverage).map(row=>row.id),['person','manual','no-match','guest']);
  assert.deepEqual(sortJobApplicants(rows,'newest',coverage).map(row=>row.id),['guest','manual','person','no-match']);
  assert.deepEqual(sortJobApplicants(rows,'oldest',coverage).map(row=>row.id),['no-match','person','manual','guest']);
});

test('coverage and missing terms stay within the authorized job and use known skills only',async()=>{
  const recruiter='aac10000-0000-4000-8000-000000000001';
  const candidate='aac10000-0000-4000-8000-000000000002';
  const outsider='aac10000-0000-4000-8000-000000000003';
  const db=await testDatabase();
  try{
    await db.query('insert into auth.users(id) values($1),($2),($3)',[recruiter,candidate,outsider]);
    await actAs(db,recruiter);
    const org=(await db.query("select create_organization('QA staff','employer') id")).rows[0].id;
    const createJob=async(title,requirements)=>(await db.query(
      "insert into jobs(organization_id,title,location,description,requirements,type,is_public) values($1,$2,'Tel Aviv','QA',$3,'full-time',true) returning id",
      [org,title,requirements])).rows[0].id;
    const job=await createJob('QA technical role','SQL and Python');
    const sparseJob=await createJob('QA with thin description','SQL');
    await actAs(db,candidate);
    await db.query("insert into candidate_profiles(user_id,full_name,skills) values($1,'QA profile','SQL')",[candidate]);
    const apply=async target=>(await db.query("insert into applications(job_id,candidate_id,cover_letter) values($1,$2,'QA application') returning id",[target,candidate])).rows[0].id;
    const application=await apply(job);
    const sparseApplication=await apply(sparseJob);
    await db.exec('reset role');
    const guest=(await db.query("insert into applications(job_id,guest_email,cover_letter) values($1,'guest@example.invalid','QA application') returning id",[job])).rows[0].id;
    await actAs(db,recruiter);
    await db.query("update applications set status='reviewing' where id=$1",[application]);
    const read=async(target,apps,placements=[])=>{
      const result=await db.query('select * from job_applicant_skill_coverage($1,$2::uuid[],$3::uuid[])',[target,apps,placements]);
      return Object.fromEntries(result.rows.map(row=>[row.record_id,row]));
    };
    const contact=(await db.query("insert into candidates(organization_id,owner_id,full_name,email,visibility,skills) values($1,$2,'QA pool candidate','pool@example.invalid','shared','Excel') returning id",[org,recruiter])).rows[0].id;
    const placement=(await db.query("insert into candidate_placements(organization_id,candidate_id,job_id,created_by) values($1,$2,$3,$4) returning id",[org,contact,job,recruiter])).rows[0].id;
    const results=await read(job,[application,guest,sparseApplication],[placement]);
    assert.equal(results[application].percentage,50);
    assert.deepEqual(results[application].missing_skills,['Python']);
    assert.equal(results[guest].percentage,null);
    assert.deepEqual(results[guest].missing_skills,['Python','SQL']);
    assert.equal(results[guest].profile_has_skills,false);
    assert.equal(results[placement].manual,true);
    assert.equal(results[placement].percentage,0);
    assert.equal(results[sparseApplication],undefined);
    assert.equal((await read(sparseJob,[sparseApplication]))[sparseApplication].percentage,null);
    const view=(await db.query("insert into recruitment_team_views(organization_id,name,columns,rank_by_match) values($1,'QA saved view',array['applicant'],true) returning id,sort_order",[org])).rows[0];
    assert.equal(view.sort_order,null);
    const updated=(await db.query("update recruitment_team_views set sort_order='oldest',rank_by_match=false where id=$1 returning sort_order",[view.id])).rows[0];
    assert.equal(updated.sort_order,'oldest');
    await actAs(db,outsider);
    assert.deepEqual(await read(job,[application,guest],[placement]),{});
    await actAs(db,candidate);
    assert.deepEqual(await read(job,[application]),{});
    await db.exec('reset role; set role anon');
    await assert.rejects(read(job,[application]),/permission denied/);
  }finally{await db.close();}
});
