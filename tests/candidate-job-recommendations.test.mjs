import assert from 'node:assert/strict';
import {test} from 'node:test';
import {compareCandidateRecommendations} from '../lib/candidate-recommendation-order.mjs';
import {testDatabase,actAs} from './support/database.mjs';

test('recommendations sort scores descending with zero before unknown',()=>{
  assert.deepEqual([undefined,25,100,0,50,undefined].sort((a,b)=>compareCandidateRecommendations(a,b)),
    [100,50,25,0,undefined,undefined]);
});

test('recommendations honor expiry, identity, own skills and public job visibility',async()=>{
  const ids = Array.from({length:8},(_,i)=>`a1190000-0000-4000-8000-00000000000${i+1}`);
  const [owner,paid,free,expired,empty,future,unconfirmed,otherPaid] = ids;
  const db = await testDatabase();
  const read=async()=>(await db.query('select public.my_candidate_job_recommendations() as data')).rows[0].data;
  try {
    for(const id of ids) await db.query(
      "insert into auth.users(id,email,email_confirmed_at) values($1,($1::uuid)::text||'@example.invalid',case when $2 then now() end)",
      [id,id!==unconfirmed]);
    for(const [id,from,until] of [[paid,-1,1],[expired,-2,-1],[empty,-1,1],[future,1,2],[unconfirmed,-1,1],[otherPaid,-1,1],[owner,-1,1]]) {
      await db.query("insert into candidate_match_subscriptions values($1,now()+$2::int*interval '1 day',now()+$3::int*interval '1 day')",[id,from,until]);
    }
    await db.query("update auth.users set raw_user_meta_data='{\"account_type\":\"employer\"}' where id=$1",[owner]);
    await actAs(db,owner);
    const org=(await db.query("select create_organization('QA Recommendation Employer','employer') as id")).rows[0].id;
    const createJob=async(title,requirements,isPublic=true)=>(await db.query(
      "insert into jobs(organization_id,title,location,description,requirements,type,is_public) values($1,$2,'Tel Aviv','QA only',$3,'full-time',$4) returning id",
      [org,title,requirements,isPublic])).rows[0].id;
    const top=await createJob('QA best','SQL and Python');
    const partial=await createJob('QA partial','SQL and Excel');
    const zero=await createJob('QA zero','Excel and AWS');
    await createJob('QA private','SQL and Python',false);
    const closed=await createJob('QA closed','SQL and Python');
    await db.query("update jobs set status='closed' where id=$1",[closed]);
    await createJob('QA insufficient data','SQL');
    assert.equal(await read(),null);
    await actAs(db,paid);
    await db.query("insert into candidate_profiles(user_id,full_name,skills) values($1,'QA Candidate','SQL, Python')",[paid]);
    let result=await read();
    assert.equal(result.profile_ready,true);
    assert.deepEqual(result.scores.filter(s=>!s.external).map(s=>[s.id,s.percentage,s.missing]),[
      [top,100,[]],[partial,50,['Excel']],[zero,0,['AWS','Excel']],
    ]);
    await assert.rejects(db.query('select * from candidate_match_subscriptions'),/permission denied/);
    await assert.rejects(db.query("update candidate_match_subscriptions set active_until=now()+interval '1 year'"),/permission denied/);
    for(const id of [free,expired,future,unconfirmed]) {
      await actAs(db,id);
      assert.equal(await read(),null);
    }
    await actAs(db,empty);
    result=await read();
    assert.equal(result.profile_ready,false);
    assert.deepEqual(result.scores,[]);
    await actAs(db,otherPaid);
    await db.query("insert into candidate_profiles(user_id,full_name,skills) values($1,'QA Second Candidate','Excel, AWS')",[otherPaid]);
    result=await read();
    assert.equal(result.scores.find(s=>s.id===top).percentage,0);
    assert.equal(result.scores.find(s=>s.id===zero).percentage,100);
    await actAs(db,paid);
    await db.query("update candidate_profiles set skills='SQL, Python, Excel' where user_id=$1",[paid]);
    assert.equal((await read()).scores.find(s=>s.id===partial).percentage,100);
    await db.exec('reset role;set role anon');
    await assert.rejects(read(),/permission denied/);
  }finally {
    await db.close();
  }
});
