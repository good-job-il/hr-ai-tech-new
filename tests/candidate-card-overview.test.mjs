import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {actAs,testDatabase} from './support/database.mjs';

test('candidate overview returns the actual CV, last sent referral and next open action for the authorized card',async()=>{
  const pg=await testDatabase();
  try{
    const owner=randomUUID(), outsider=randomUUID(), candidate=randomUUID(), other=randomUUID();
    const job=randomUUID(), closedJob=randomUUID(), client=randomUUID(), placement=randomUUID(), closed=randomUUID(), submission=randomUUID();
    const cv=randomUUID(), license=randomUUID(), branded=randomUUID(), otherCv=randomUUID();
    await pg.query("insert into auth.users(id,email) values($1,'qa-owner@example.invalid'),($2,'qa-outside@example.invalid')",[owner,outsider]);
    await actAs(pg,owner);
    const org=(await pg.query("select create_organization('QA Overview','agency') id")).rows[0].id;
    await pg.exec('reset role');
    await pg.query("insert into candidates(id,organization_id,owner_id,full_name,email,visibility) values($1,$2,$3,'נועם לביא','qa-noam@example.invalid','shared'),($4,$2,$3,'Another QA candidate','qa-different@example.invalid','shared')",[candidate,org,owner,other]);
    await pg.query("insert into account_settings(user_id,full_name) values($1,'מיה ארז') on conflict(user_id) do update set full_name=excluded.full_name",[owner]);
    await pg.query("update candidates set driving_license='C1',availability='זמינות מיידית',skills='חלוקה והפצה' where id=$1",[candidate]);
    await pg.query("insert into agency_clients(id,organization_id,name) values($1,$2,'אופק לוגיסטיקה')",[client,org]);
    await pg.query("insert into jobs(id,organization_id,client_id,title,location,type,description,is_public) values($1,$2,$3,'נהג חלוקה','חיפה','full-time','QA vacancy',false),($4,$2,$3,'Old job','חיפה','full-time','QA vacancy',false)",[job,org,client,closedJob]);
    await pg.query("insert into candidate_placements(id,organization_id,candidate_id,job_id,created_by,status) values($1,$2,$3,$4,$5,'reviewing'),($6,$2,$3,$7,$5,'hired')",[placement,org,candidate,job,owner,closed,closedJob]);
    await pg.query("insert into candidate_submissions(id,organization_id,placement_id,requested_by,status,sent_at) values($1,$2,$3,$4,'sent','2026-12-11T09:20Z'),(gen_random_uuid(),$2,$5,$4,'pending',null)",[submission,org,placement,owner,closed]);
    await pg.query("insert into recruitment_followups(placement_id,coordinator,next_action,due_date) values($1,$2,'לבקש משוב מאופק לוגיסטיקה','2026-12-15'),($3,$2,'Already hired','2026-12-12')",[placement,owner,closed]);
    await pg.query(`insert into candidate_documents(id,organization_id,candidate_id,label,object_path,uploaded_by,created_at) values
      ($1,$2,$3,'קורות חיים מקוריים','qacv.pdf',$4,'2026-12-09'),
      ($5,$2,$3,'רישיון נהיגה','qalicense.pdf',$4,'2026-12-12'),
      ($6,$2,$3,'קורות חיים ממותגים','qabranded.pdf',$4,'2026-12-12'),
      ($7,$2,$8,'CV other candidate','qaother.pdf',$4,'2026-12-12')`,[cv,org,candidate,owner,license,branded,otherCv,other]);
    const record=async id=>(await pg.query('select candidate_card_overview($1,$2) data',[org,id])).rows[0].data;
    await actAs(pg,owner);
    const exact=(await pg.query('select read_organization_candidate($1) data',[candidate])).rows[0].data;
    assert.equal(exact.coordinator_name,'מיה ארז');
    assert.equal(exact.driving_license,'C1');
    assert.equal(exact.availability,'זמינות מיידית');
    assert.equal(exact.skills,'חלוקה והפצה');
    const overview=await record(candidate);
    assert.deepEqual(overview.cv,{id:cv,label:'קורות חיים מקוריים'});
    assert.equal(overview.referral.source,'native');
    assert.equal(overview.referral.job,'נהג חלוקה');
    assert.equal(overview.referral.client,'אופק לוגיסטיקה');
    assert.equal(overview.referral.occurred_at,'2026-12-11T09:20:00+00:00');
    assert.equal(overview.next_action.title,'לבקש משוב מאופק לוגיסטיקה');
    assert.equal(overview.next_action.assigned_to_me,true);
    assert.equal(overview.next_action.due_date,'2026-12-15');
    assert.equal(overview.recent.length,3);
    assert.doesNotMatch(JSON.stringify(overview),/object_path|qacv\.pdf|other candidate/);
    const empty=await record(other);
    assert.equal(empty.referral,null);
    assert.equal(empty.next_action,null);

    await pg.exec('reset role');
    const history=[{key:'civi-package:referral:1',kind:'הפניה מ־Civi',occurred_at:'2026-12-12T10:00:00Z',body:'הופנה לראיון',job_label:'הפצת ציוד',client_label:'לקוח היסטורי'}];
    await pg.query("select import_candidate_source_events($1,'overview-qa',$2)",[candidate,JSON.stringify(history)]);
    await actAs(pg,owner);
    assert.equal((await record(candidate)).referral.body,'הופנה לראיון');
    assert.equal((await record(candidate)).referral.source,'civi');
    await actAs(pg,outsider);
    await assert.rejects(record(candidate),{code:'42501'});
    assert.equal((await pg.query('select read_organization_candidate($1) data',[candidate])).rows[0].data,null);
  }finally{await pg.close()}
});
