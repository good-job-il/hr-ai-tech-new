import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {actAs,testDatabase} from './support/database.mjs';

test('candidate pool consent defaults closed, scopes discovery with one-time consent', async ()=>{
  const db=await testDatabase();
  const [recruiter,admin,candidate,unverified,agency,otherOrg,approved,legacy,otherRow,recent,job,employer,employerRow]=Array.from({length:13},randomUUID);
  const getPool=async(org,filters={})=>(await db.query('select public.search_candidate_pool($1,$2) as pool',[org,filters])).rows[0].pool;
  const accept=async ()=>(await db.query("select public.accept_my_candidate_search_consent('2026-12-04') as enabled")).rows[0].enabled;
  try {
    await db.query("insert into auth.users(id,email,email_confirmed_at) values ($1,'staff@example.invalid',now()),($2,'admin@example.invalid',now()),($3,'verified@example.invalid',now()),($4,'unverified@example.invalid',null)",[recruiter,admin,candidate,unverified]);
    await db.query("insert into public.organizations(id,name,kind) values ($1,'Agency','agency'),($2,'Another agency','agency'),($3,'Employer','employer')",[agency,otherOrg,employer]);
    await db.query("insert into public.memberships(organization_id,user_id,role) values ($1,$2,'org_admin'),($1,$3,'org_admin'),($4,$2,'org_admin')",[agency,recruiter,admin,employer]);
    await db.query("insert into public.platform_admins(user_id) values($1)",[admin]);
    await db.query("insert into public.candidates(id,organization_id,owner_id,created_by,full_name,email,visibility,current_company,experience_years) values ($1,$4,$5,$5,'Approved Example','verified@example.invalid','shared','Demo Corp',5),($2,$4,$5,$5,'Legacy Example','legacy@example.invalid','shared','Demo Corp',5),($3,$6,$5,$5,'Other Organization','verified@example.invalid','shared','Demo Corp',5),($7,$8,$5,$5,'Employer Record','verified@example.invalid','shared','Demo Corp',5)",[approved,legacy,otherRow,agency,recruiter,otherOrg,employerRow,employer]);
    await db.query("insert into public.jobs(id,organization_id,title,location,description,type) values($1,$2,'Test role','Test','Test','full-time')",[job,agency]);
    await db.query("insert into public.candidate_placements(organization_id,candidate_id,job_id,created_by) values($1,$2,$3,$4)",[agency,legacy,job,recruiter]);

    await actAs(db,recruiter);
    assert.equal((await getPool(agency)).count,0);
    assert.equal((await db.query('select count(*)::int as count from public.candidate_placements where job_id=$1',[job])).rows[0].count,1);
    assert.equal((await db.query('select * from public.export_candidates($1)',[agency])).rows.length,0);
    // Simulate the transaction-scoped context set by the HTTP API. Raw filters
    // cannot return an unconsented record even when it is in an existing process.
    await db.query("select set_config('request.path','/candidates',false), set_config('request.jwt.claims','{}',false)");
    assert.deepEqual((await db.query("select id from public.candidates where lower(current_company) like '%demo%'")).rows,[]);
    assert.deepEqual((await db.query("select id from public.candidates where id=$1",[legacy])).rows,[]);
    const known=(await db.query('select public.read_organization_candidate($1) as card',[legacy])).rows[0].card;
    assert.equal(known.id,legacy);
    assert.equal((await db.query('select public.read_organization_candidate($1) as card',[otherRow])).rows[0].card,null);
    await db.query("select set_config('request.path','/candidate_placements',false)");
    assert.deepEqual((await db.query('select id from public.candidates where id=$1',[legacy])).rows,[{id:legacy}]);
    assert.deepEqual((await db.query('select id from public.candidates where id=$1',[approved])).rows,[]);
    await db.query("select set_config('request.path','/organizations',false)");
    assert.deepEqual((await db.query('select id from public.candidates where id=$1',[legacy])).rows,[]);
    await db.query("select set_config('request.path','/candidates',false)");
    await db.query("insert into public.candidates(id,organization_id,owner_id,full_name,email,visibility) values($1,$2,$3,'Manual record','manual@example.invalid','shared')",[recent,agency,recruiter]);
    assert.equal((await db.query('select public.read_organization_candidate($1) as card',[recent])).rows[0].card.id,recent);
    await actAs(db,unverified);
    await assert.rejects(accept(),/EMAIL_CONFIRMATION_REQUIRED/);
    await actAs(db,candidate);
    assert.equal(await accept(),true);
    await actAs(db,recruiter);
    assert.deepEqual((await getPool(agency,{company:'Demo Corp',experience_min:'4'})).rows.map(row=>row.id),[approved]);
    assert.deepEqual((await db.query('select id from public.candidates where organization_id=$1',[agency])).rows,[{id:approved}]);
    assert.deepEqual((await getPool(employer,{query:'Employer'})).rows.map(row=>row.id),[employerRow]);
    await assert.rejects(getPool(otherOrg),/Not permitted/);
    await actAs(db,admin);
    assert.equal((await getPool(agency)).count,3);
    await db.exec('reset role');
    await actAs(db,recruiter);
    assert.equal((await getPool(agency)).count,1);
    await actAs(db,candidate);
    assert.equal(await accept(),true);
    await assert.rejects(db.query("select public.set_my_candidate_search_consent(false,'2026-12-04')"),{code:'42883'});
    await assert.rejects(db.query('update public.candidate_search_consent set revoked_at=now()'),{code:'42501'});
    await actAs(db,recruiter);
    assert.equal((await getPool(agency,{query:'Approved'})).count,1);
    assert.equal((await getPool(employer)).count,1);
    assert.equal((await db.query('select count(*)::int as count from public.candidate_placements where job_id=$1',[job])).rows[0].count,1);
    await db.exec('reset role');
    assert.deepEqual((await db.query('select accepted from public.candidate_search_consent_events order by id')).rows,[{accepted:true}]);
  } finally {
    await db.close();
  }
});
