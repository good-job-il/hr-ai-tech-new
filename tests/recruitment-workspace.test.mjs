import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {actAs,testDatabase} from './support/database.mjs';

test('hiring workflow preserves stable stage keys, scopes staff updates and enforces required fields',async()=>{
  const db=await testDatabase();
  const [org,otherOrg,admin,staff,viewer,outsider,applicant,candidate,job,application,placement,field]=Array.from({length:12},randomUUID);
  const getConfig=async()=> (await db.query('select public.recruitment_workspace_config($1) as config',[org])).rows[0].config;
  const definitions=[{id:field,label_he:'תוצאת סינון',label_en:'Screening outcome',required_stage:'interview'}];
  const settings=(lang,names,base)=>db.query('select public.save_recruitment_workspace_config($1,$2,$3,$4,$5)',[org,lang,names,JSON.stringify(definitions),base]);
  const followup=(manual,target,values,revision=null)=>db.query(
    'select public.save_recruitment_followup($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
    [manual?placement:application,manual,'Call after screening','2026-12-08',values,null,false,revision,'reviewing',target]);
  const stage=(manual,key)=>db.query(`update public.${manual?'candidate_placements':'applications'} set status=$1 where id=$2 returning status`,[key,manual?placement:application]);
  const read=()=>db.query('select * from public.recruitment_job_followups($1)',[job]);
  try{
    await db.query("insert into auth.users(id,email) select id,id::text||'@example.invalid' from unnest($1::uuid[]) id",[[admin,staff,viewer,outsider,applicant]]);
    await db.query("insert into public.organizations(id,name,kind) values($1,'Hiring QA','agency'),($2,'Other QA','employer')",[org,otherOrg]);
    await db.query("insert into public.memberships(organization_id,user_id,role) values($1,$2,'org_admin'),($1,$3,'recruitment_coordinator'),($1,$4,'viewer'),($5,$6,'org_admin')",[org,admin,staff,viewer,otherOrg,outsider]);
    await db.query("insert into public.jobs(id,organization_id,title,location,description,type) values($1,$2,'QA job','QA','QA','full-time')",[job,org]);
    await db.query("insert into public.candidates(id,organization_id,owner_id,created_by,full_name,email,visibility) values($1,$2,$3,$3,'QA person','qa-person@example.invalid','shared')",[candidate,org,staff]);
    await db.query("insert into public.applications(id,job_id,candidate_id,handler_id,cover_letter) values($1,$2,$3,$4,'QA')",[application,job,applicant,staff]);
    await db.query('insert into public.candidate_placements(id,job_id,candidate_id,organization_id,created_by) values($1,$2,$3,$4,$5)',[placement,job,candidate,org,staff]);
    await actAs(db,admin);
    const original=await getConfig();
    await settings('he',{interview:'שיחת צוות'},original);
    await assert.rejects(settings('en',{interview:'Team call'},original),{code:'40001'});
    await settings('en',{interview:'Team call'},await getConfig());
    assert.deepEqual((await getConfig()).stage_names,{he:{interview:'שיחת צוות'},en:{interview:'Team call'}});

    await actAs(db,staff);
    await assert.rejects(settings('he',{interview:'שינוי'},await getConfig()),{code:'42501'});
    for(const manual of [false,true]){
      assert.equal((await stage(manual,'reviewing')).rows[0].status,'reviewing');
      await assert.rejects(stage(manual,'interview'),/RECRUITMENT_STAGE_FIELDS_REQUIRED/);
      await assert.rejects(followup(manual,'interview',{[field]:'   '}),/RECRUITMENT_STAGE_FIELDS_REQUIRED/);
      await followup(manual,'interview',{[field]:'Passed'});
    }
    const metadata=(await read()).rows;
    assert.equal(metadata.length,2);
    assert.ok(metadata.every(row=>row.next_action==='Call after screening'&&row.field_values[field]==='Passed'));

    await actAs(db,viewer);
    assert.equal((await stage(false,'offer')).rows.length,0);
    await assert.rejects(followup(true,null,{}),{code:'42501'});
    assert.equal((await read()).rows.length,0);
    await actAs(db,outsider);
    assert.equal(await getConfig(),null);
    assert.equal((await read()).rows.length,0);
    await actAs(db,applicant);
    assert.equal((await read()).rows.length,0);
    await assert.rejects(db.query('select * from public.recruitment_followups'),{code:'42501'});
    await db.exec('reset role');
    assert.equal((await db.query('select status from public.applications where id=$1',[application])).rows[0].status,'interview');
    assert.equal((await db.query("select status from public.application_activity where application_id=$1 and status='interview'",[application])).rows[0].status,'interview');
    assert.equal((await db.query("select actor_id from public.management_audit where entity_id=$1 and action='stage_change' and details->>'to'='interview'",[application])).rows[0].actor_id,staff);
    assert.equal((await db.query("select actor_id from public.placement_activity where placement_id=$1 and status='interview'",[placement])).rows[0].actor_id,staff);
  }finally{await db.close();}
});
