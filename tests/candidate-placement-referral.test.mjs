import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {actAs,testDatabase} from './support/database.mjs';

test('an authorized private candidate can be assigned and referred from the card without becoming discoverable',async()=>{
  const pg=await testDatabase();
  const [owner,staff,viewer,clientUser,org,otherOrg,candidate,otherCandidate,hiddenCandidate,archived,client,job,closedJob]=Array.from({length:13},randomUUID);
  const first=async(sql,parameters=[])=> (await pg.query(sql,parameters)).rows[0];
  const assign=(user,person=candidate,vacancy=job)=>first(
    "insert into candidate_placements(organization_id,candidate_id,job_id,created_by,source) values($1,$2,$3,$4,'manual') returning id",
    [org,person,vacancy,user]
  );
  const request=async(user,path)=>{
    await actAs(pg,user);
    await pg.query("select set_config('request.path',$1,false),set_config('request.jwt.claims','{}',false)",[path]);
  };
  try{
    await pg.query("insert into auth.users(id,email,email_confirmed_at) select id,id::text||'@example.invalid',now() from unnest($1::uuid[]) id",[[owner,staff,viewer,clientUser]]);
    await pg.query("insert into organizations(id,name,kind) values($1,'Fixture agency','agency'),($2,'Other agency','agency')",[org,otherOrg]);
    await pg.query("insert into memberships(organization_id,user_id,role,approval_required) values($1,$2,'org_admin',false),($1,$3,'recruitment_coordinator',true),($1,$4,'viewer',false),($5,$3,'org_admin',false)",[org,owner,staff,viewer,otherOrg]);
    await pg.query("insert into agency_clients(id,organization_id,name) values($1,$2,'Fixture client')",[client,org]);
    await pg.query("insert into client_portal_members(client_id,user_id) values($1,$2)",[client,clientUser]);
    await pg.query("insert into jobs(id,organization_id,client_id,title,location,description,type,status,is_public) values($1,$3,$4,'Fixture job','Test','Test','full-time','open',false),($2,$3,$4,'Closed fixture job','Test','Test','full-time','closed',false)",[job,closedJob,org,client]);
    await pg.query("insert into candidates(id,organization_id,owner_id,created_by,full_name,email,visibility) values($1,$5,$7,$7,'Card fixture','card@example.invalid','personal'),($2,$6,$7,$7,'Other org fixture','other@example.invalid','shared'),($3,$5,$8,$8,'Hidden fixture','hidden@example.invalid','personal'),($4,$5,$7,$7,'Archived fixture','archived@example.invalid','personal')",[candidate,otherCandidate,hiddenCandidate,archived,org,otherOrg,staff,owner]);
    await pg.query('update candidates set archived_at=now() where id=$1',[archived]);

    await request(staff,'/rpc/read_organization_candidate');
    assert.equal((await first('select read_organization_candidate($1) card',[candidate])).card.id,candidate);
    await request(staff,'/candidates');
    assert.equal(await first('select id from candidates where id=$1',[candidate]),undefined);

    await request(staff,'/candidate_placements');
    await assert.rejects(assign(staff,otherCandidate),{code:'42501'});
    await assert.rejects(assign(staff,hiddenCandidate),{code:'42501'});
    await assert.rejects(assign(staff,archived),{code:'42501'});
    await assert.rejects(assign(staff,candidate,closedJob),{code:'42501'});
    await assert.rejects(assign(owner),{code:'42501'});
    await request(viewer,'/candidate_placements');
    await assert.rejects(assign(viewer),{code:'42501'});
    await request(staff,'/candidate_placements');
    const {id:placement}=await assign(staff);
    await assert.rejects(assign(staff),{code:'23505'});
    await pg.query('select request_candidate_submission($1)',[placement]);
    const submission=await first('select id,status from candidate_submissions where placement_id=$1',[placement]);
    assert.equal(submission.status,'pending');

    await request(owner,'/rpc/decide_candidate_submission');
    await pg.query("select decide_candidate_submission($1,true,'Approved fixture')",[submission.id]);
    await request(staff,'/rpc/share_candidate_portal');
    const {id:presentation}=await first("select share_candidate_portal($1,'Fixture screening summary') id",[submission.id]);

    await request(clientUser,'/rpc/client_portal_data');
    const {portal}=await first('select client_portal_data() portal');
    assert.deepEqual(portal.presentations.map(item=>item.id),[presentation]);
    await pg.query("select submit_client_feedback($1,'note','Fixture client feedback')",[presentation]);

    await request(staff,'/rpc/placement_pilot_details');
    const {details}=await first('select placement_pilot_details($1) details',[placement]);
    assert.equal(details.presentations[0].feedback[0].note,'Fixture client feedback');
    await request(staff,'/candidates');
    assert.equal(await first('select id from candidates where id=$1',[candidate]),undefined);
  }finally{
    await pg.close();
  }
});
