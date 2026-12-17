import {test} from 'node:test';
import assert from 'node:assert/strict';
import {testDatabase,actAs} from './support/database.mjs';

test('permanent closure previews open work and the team lead can pass it to a direct report',async()=>{
  const pg=await testDatabase();
  try{
    const [admin,lead,departing,replacement,otherLead,otherRecruiter,applicant]=
      Array.from({length:7},(_,index)=>`bc000000-0000-4000-8000-${String(index+1).padStart(12,'0')}`);
    for(const [index,user] of [admin,lead,departing,replacement,otherLead,otherRecruiter,applicant].entries()){
      await pg.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[user,`handover${index}@example.invalid`]);
    }
    const row=async(sql,params=[]) => (await pg.query(sql,params)).rows[0];
    await actAs(pg,admin);
    const {id:org}=await row("select create_organization('Handover test agency','agency') as id");
    for(const [user,role,manager] of [
      [lead,'team_lead',admin],[otherLead,'team_lead',admin],[departing,'recruitment_coordinator',lead],
      [replacement,'recruitment_coordinator',lead],[otherRecruiter,'recruitment_coordinator',otherLead],
    ]){
      await pg.query('select set_member_role($1,$2,$3)',[org,user,role]);
      await pg.query('select configure_member($1,$2,$3,false)',[org,user,manager]);
    }
    const {id:job}=await row("insert into jobs(organization_id,title,location,description,type) values ($1,'Test job','Haifa','Fixture','full-time') returning id",[org]);
    await actAs(pg,departing);
    const {id:candidate}=await row("insert into candidates(organization_id,owner_id,full_name,email) values($1,$2,'Test candidate','handover-candidate@example.invalid') returning id",[org,departing]);
    const path=`${org}/${candidate}/resume.pdf`;
    await pg.query("insert into candidate_documents(organization_id,candidate_id,object_path,label,uploaded_by) values($1,$2,$3,'CV original',$4)",[org,candidate,path,departing]);
    await pg.query("select add_candidate_internal_note($1,'Original screening history')",[candidate]);
    await pg.exec('reset role');
    const {id:placement}=await row("insert into candidate_placements(organization_id,candidate_id,job_id,created_by,status) values($1,$2,$3,$4,'reviewing') returning id",[org,candidate,job,departing]);
    await pg.query("insert into recruitment_followups(placement_id,coordinator,next_action) values($1,$2,'Call the client')",[placement,departing]);
    await pg.query("insert into placement_interviews(placement_id,starts_at) values($1,now()+interval '1 day')",[placement]);
    const {id:client}=await row("insert into agency_clients(organization_id,name) values($1,'Test client') returning id",[org]);
    const {id:submission}=await row("insert into candidate_submissions(organization_id,placement_id,requested_by,status) values($1,$2,$3,'sent') returning id",[org,placement,departing]);
    const {id:referral}=await row("insert into client_presentations(client_id,placement_id,submission_id,snapshot,shared_by) values($1,$2,$3,'{}',$4) returning id",[client,placement,submission,departing]);
    const {id:application}=await row("insert into applications(job_id,candidate_id,cover_letter,handler_id) values($1,$2,'Fixture',$3) returning id",[job,applicant,departing]);
    const {id:task}=await row("insert into recruitment_tasks(organization_id,created_by,title) values($1,$2,'Open task') returning id",[org,departing]);
    const {id:done}=await row("insert into recruitment_tasks(organization_id,created_by,title,done) values($1,$2,'Completed task',true) returning id",[org,departing]);

    await actAs(pg,otherLead);
    await assert.rejects(row('select preview_team_closure($1,$2)',[org,departing]),/NOT_PERMITTED/);
    await actAs(pg,admin);
    await assert.rejects(row("select set_member_status($1,$2,'closed')",[org,departing]),/HANDOVER_PREVIEW_REQUIRED/);
    await actAs(pg,lead);
    const preview=async()=> (await row('select preview_team_closure($1,$2) data',[org,departing])).data;
    const original=await preview();
    assert.equal(original.recipient,lead);
    assert.deepEqual(original.items.map(item=>item.kind),['application','candidate','interview','placement','referral','task']);
    assert.ok(original.items.some(item=>item.id===referral));
    await pg.exec('reset role');
    await pg.query("insert into recruitment_tasks(organization_id,created_by,title) values($1,$2,'Added since preview')",[org,departing]);
    await actAs(pg,lead);
    await assert.rejects(row('select close_team_member($1,$2,$3)',[org,departing,original]),/HANDOVER_PREVIEW_CHANGED/);
    await row('select close_team_member($1,$2,$3)',[org,departing,await preview()]);
    assert.equal((await row('select owner_id,created_by from candidates where id=$1',[candidate])).owner_id,lead);
    assert.equal((await row('select handler_id from applications where id=$1',[application])).handler_id,lead);
    const {id:handover}=await row('select id from list_team_handovers($1)',[org]);
    await assert.rejects(row('select forward_team_handover($1,$2,$3)',[org,handover,otherRecruiter]),/NOT_PERMITTED/);
    await row('select forward_team_handover($1,$2,$3)',[org,handover,replacement]);
    await assert.rejects(row('select forward_team_handover($1,$2,$3)',[org,handover,replacement]),/NOT_PERMITTED/);
    assert.equal(await row('select id from list_team_handovers($1)',[org]),undefined);

    await actAs(pg,replacement);
    assert.deepEqual(await row('select owner_id,created_by from candidates where id=$1',[candidate]),
      {owner_id:replacement,created_by:departing});
    assert.equal((await row('select handler_id from applications where id=$1',[application])).handler_id,replacement);
    assert.equal((await row('select assigned_to from recruitment_tasks where id=$1',[task])).assigned_to,replacement);
    assert.equal((await row('select object_path,uploaded_by from candidate_documents where candidate_id=$1',[candidate])).object_path,path);
    const activity=(await row("select candidate_activity($1,'','','',0) data",[candidate])).data.rows;
    assert.ok(activity.some(event=>event.body==='Original screening history'));
    assert.equal(activity.filter(event=>event.kind==='team_handover').length,2);

    await actAs(pg,departing);
    assert.equal(await row('select id from candidates where id=$1',[candidate]),undefined);
    await pg.exec('reset role');
    assert.equal((await row('select assigned_to from recruitment_tasks where id=$1',[done])).assigned_to,null);
    assert.deepEqual(await row('select coordinator,next_action from recruitment_followups where placement_id=$1',[placement]),
      {coordinator:replacement,next_action:'Call the client'});
    assert.equal((await row('select shared_by from client_presentations where id=$1',[referral])).shared_by,departing);
    assert.equal((await row('select status from memberships where organization_id=$1 and user_id=$2',[org,departing])).status,'closed');
  }finally{
    await pg.close();
  }
});
