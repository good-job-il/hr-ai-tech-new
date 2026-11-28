import assert from 'node:assert/strict';
import {test} from 'node:test';
import {testDatabase,actAs} from './support/database.mjs';
import {matchesSearch,rankNewApplications,savedSearchFilters} from '../lib/candidate-job-search.mjs';
import {verifiedJobConditions} from '../lib/verified-job-conditions.mjs';

test('ranking preserves other positions and distinguishes zero from missing information',()=>{
  const rows=['missing','manual','zero','review','strong'].map((id,index)=>({
    id,status:id==='review'?'reviewing':'submitted',manual:id==='manual',created_at:new Date(index*1000).toISOString(),
  }));
  assert.deepEqual(rankNewApplications(rows,{zero:0,strong:100,review:100}).map(row=>row.id),
    ['strong','manual','zero','review','missing']);
});

test('job alerts use catalog filters and remote keyword matches without broadening geographic results',()=>{
  const filter=savedSearchFilters({query:' מחסן ',location:'נתניה',category:''});
  const job={id:'job',title:'Logistics',location:'נתניה',description:''};
  assert.equal(matchesSearch(job,filter,new Set(['job:job']),['מחסן']),true);
  assert.equal(matchesSearch({...job,location:'חיפה'},filter,new Set(['job:job']),['מחסן']),false);
  assert.equal(matchesSearch(job,filter,new Set(),['מחסן']),false);
  assert.equal(verifiedJobConditions({...job,id:'aa6fb0bf-499d-49b8-bbef-461cd7b9d81d'}),null);
});

test('only authorized recruiters receive new application scores; private searches alert once per public match',async()=>{
  const users=['c8100000-0000-4000-8000-000000000001','c8100000-0000-4000-8000-000000000002','c8100000-0000-4000-8000-000000000003'];
  const [recruiter,candidate,outsider]=users;
  const pg=await testDatabase();
  try {
    await pg.query('insert into auth.users(id) values($1),($2),($3)',users);
    await actAs(pg,recruiter);
    const org=(await pg.query("select create_organization('Search QA','employer') as id")).rows[0].id;
    async function makeJob(title,isPublic){
      return (await pg.query("insert into jobs(organization_id,title,location,description,requirements,type,is_public) values($1,$2,'נתניה','Fixture','SQL and Python','full-time',$3) returning id",[org,title,isPublic])).rows[0].id;
    }
    const first=await makeJob('Baseline job',true);
    const second=await makeJob('New job',true);
    const hidden=await makeJob('Private job',false);
    await actAs(pg,candidate);
    await pg.query("insert into candidate_profiles(user_id,full_name,skills) values($1,'QA person','SQL')",[candidate]);
    const application=(await pg.query('insert into applications(job_id,candidate_id,cover_letter) values($1,$2,$$QA application$$) returning id',[first,candidate])).rows[0].id;
    assert.equal((await pg.query('select * from new_application_skill_matches($1::uuid[])',[[application]])).rows.length,0);
    const search=(await pg.query("select save_candidate_job_search('{\"query\":\"sql\"}',$1::jsonb,true) id",[JSON.stringify([{id:first,external:false}])])).rows[0].id;
    const items=JSON.stringify([first,second,hidden].map(id=>({id,external:false})));
    await pg.query('select sync_candidate_job_search($1,$2::jsonb)',[search,items]);
    await pg.query('select sync_candidate_job_search($1,$2::jsonb)',[search,items]);
    assert.deepEqual((await pg.query('select job_id from candidate_job_search_matches where notified_at is not null')).rows,[{job_id:second}]);
    await pg.query('update candidate_job_search_matches set read_at=now() where job_id=$1',[second]);
    assert.equal((await pg.query('select job_id from candidate_job_search_matches where read_at is not null')).rows.length,1);
    await actAs(pg,outsider);
    assert.equal((await pg.query('select * from candidate_job_searches')).rows.length,0);
    assert.equal((await pg.query('select * from candidate_job_search_matches')).rows.length,0);
    await assert.rejects(pg.query('select sync_candidate_job_search($1,$2::jsonb)',[search,items]),/Not permitted/);
    await actAs(pg,recruiter);
    assert.deepEqual((await pg.query('select * from new_application_skill_matches($1::uuid[])',[[application]])).rows,[{application_id:application,percentage:50}]);
    await pg.query("update applications set status='reviewing' where id=$1",[application]);
    assert.equal((await pg.query('select * from new_application_skill_matches($1::uuid[])',[[application]])).rows.length,0);
  }finally{await pg.close();}
});
