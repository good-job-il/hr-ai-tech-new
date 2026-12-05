import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {actAs,testDatabase} from './support/database.mjs';

test('staff activities and status values are scoped to the card, while only the organization administrator can rename status labels', async () => {
  const db=await testDatabase();
  const [org, otherOrg, admin, coordinator, outsider, candidate, job, employerCandidate, viewer] = Array.from({length:9}, randomUUID);
  const status=()=>db.query("select public.read_organization_candidate($1)->>'search_status' as status",[candidate]).then(result=>result.rows[0].status);
  const activity=(kind='',jobFilter='')=>db.query('select public.candidate_activity($1,$2,$3) as activity',[candidate,jobFilter,kind]).then(result=>result.rows[0].activity);
  const log=(kind,vacancy=null)=>db.query('select public.log_candidate_staff_event($1,$2,$3,$4)',[candidate,kind,'Synthetic QA',vacancy]);
  try {
    await db.query("insert into auth.users(id,email) select id,id::text||'@example.invalid' from unnest($1::uuid[]) id",[[admin,coordinator,outsider,viewer]]);
    await db.query("insert into public.organizations(id,name,kind) values ($1,'Recruitment QA','agency'),($2,'Outside QA','employer')",[org,otherOrg]);
    await db.query("insert into public.memberships(organization_id,user_id,role) values ($1,$2,'org_admin'),($1,$3,'recruitment_coordinator'),($4,$5,'org_admin'),($1,$6,'viewer')",[org,admin,coordinator,otherOrg,outsider,viewer]);
    await db.query("insert into public.jobs(id,organization_id,title,location,description,type) values($1,$2,'Synthetic job','Test','Test','full-time')",[job,org]);

    await actAs(db,coordinator);
    await db.query("insert into public.candidates(id,organization_id,owner_id,full_name,email,visibility) values($1,$2,$3,'Synthetic Candidate','candidate@example.invalid','shared')",[candidate,org,coordinator]);
    assert.equal((await activity('candidate_created')).count,1);
    for(const type of ['phone_call','phone_no_answer','email_sent','screening_passed','screening_rejected','candidate_correction']) {
      await log(type);
      assert.equal((await activity(type)).count,1);
    }
    await assert.rejects(log('candidate_created'),/INVALID_EVENT_TYPE/);
    await assert.rejects(log('screening_passed',job),{code:'42501'});
    await db.query("select public.set_candidate_search_status($1,'looking')",[candidate]);
    assert.equal(await status(),'looking');
    await assert.rejects(db.query("select public.rename_candidate_status($1,'looking','he','זמין')",[org]),{code:'42501'});

    await actAs(db,admin);
    await db.query("select public.rename_candidate_status($1,'looking','he','זמין')",[org]);
    assert.deepEqual((await db.query("select public.candidate_status_names($1,'he') as names",[org])).rows[0].names,{looking:'זמין'});
    assert.deepEqual((await db.query("select public.candidate_status_names($1,'en') as names",[org])).rows[0].names,{});
    assert.equal(await status(),'looking');
    const changed=await activity('candidate_search_status');
    assert.deepEqual(changed.rows.map(row=>row.body),['unknown → looking']);
    await db.query('insert into public.candidate_placements(organization_id,candidate_id,job_id,created_by) values($1,$2,$3,$4)',[org,candidate,job,admin]);
    await log('screening_passed',job);
    assert.equal((await activity('screening_passed',job)).count,1);

    await actAs(db,coordinator);
    const details={city:'Test City',headline:'Test Role',languages:'Hebrew'};
    await db.query('select public.save_candidate_professional($1,$2)',[candidate,details]);
    await db.query('select public.save_candidate_professional($1,$2)',[candidate,details]);
    assert.equal(await status(),'looking');
    for(const type of ['candidate_details_updated','candidate_summary_updated','candidate_languages_updated']) assert.equal((await activity(type)).count,1);
    await db.query("select public.set_candidate_interest($1,'Synthetic career')",[candidate]);
    assert.equal((await activity('candidate_roles_updated')).count,1);

    await actAs(db,viewer);
    await db.query("select public.set_candidate_search_status($1,'later')",[candidate]);
    assert.equal(await status(),'later');
    await assert.rejects(db.query("select public.rename_candidate_status($1,'later','he','טסט')",[org]),{code:'42501'});

    await actAs(db,outsider);
    await assert.rejects(log('phone_call'),{code:'42501'});
    await assert.rejects(activity(),/NOT_PERMITTED/);
    await assert.rejects(db.query('select * from public.candidate_staff_events'),{code:'42501'});
    await assert.rejects(db.query("select public.set_candidate_search_status($1,'looking')",[candidate]),{code:'42501'});
    await assert.rejects(db.query("select public.rename_candidate_status($1,'looking','he','טסט')",[org]),{code:'42501'});
    assert.deepEqual((await db.query("select public.candidate_status_names($1,'he') as names",[org])).rows[0].names,{});
    await db.query("insert into public.candidates(id,organization_id,owner_id,full_name,email,visibility) values($1,$2,$3,'Employer QA Candidate','employer-candidate@example.invalid','shared')",[employerCandidate,otherOrg,outsider]);
    await db.query("select public.save_candidate_professional($1,'{\"search_status\":\"later\"}')",[employerCandidate]);
    assert.equal((await db.query("select public.read_organization_candidate($1)->>'search_status' as status",[employerCandidate])).rows[0].status,'later');
    await db.exec('reset role');
    assert.deepEqual((await db.query('select status from public.candidate_placements')).rows,[{status:'submitted'}]);
    assert.equal((await db.query('select count(*)::int as total from public.candidate_whatsapp_messages')).rows[0].total,0);
  } finally {
    await db.close();
  }
});
