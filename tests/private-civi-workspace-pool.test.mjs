import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { actAs, testDatabase } from './support/database.mjs';

test('only authorized origin-team members can discover the approved private import', async () => {
  const db = await testDatabase();
  const org = '9ebb58cd-1ebb-41bd-9b6f-07883551cac9';
  const batch = '6b1139e8-7c12-48df-8001-6fa5a844f44a';
  const [staff, viewer, suspended, agency, employer, agencyUser, employerUser, shared, personal, outsideBatch, foreign] = Array.from({ length: 11 }, randomUUID);
  const anonymousResidence = (city, page = 1) => db.query('select public.search_good_job_anonymous_residence($1,$2) as result', [city,page]).then(({rows}) => rows[0].result);
  const residenceWindow = (city, page, role, size) =>
    db.query('select public.search_good_job_anonymous_residence_results($1,$2,$3,$4) as result', [city,page,role,size]).then(({rows}) => rows[0].result);
  const workspace = (tenant, filter = {}) => db.query('select public.search_workspace_candidate_pool($1,$2) as result', [tenant, filter]).then(({rows})=>rows[0].result);
  try {
    await db.query(`insert into auth.users(id,email) select id,id::text||'@example.invalid' from unnest($1::uuid[]) id`, [[staff, viewer, suspended, agencyUser, employerUser]]);
    await db.query(`insert into public.organizations(id,name,kind) values ($1,'Origin','agency'),($2,'Other agency','agency'),($3,'Employer','employer')`, [org, agency, employer]);
    await db.query(`insert into public.memberships(organization_id,user_id,role,status) values
      ($1,$2,'recruitment_coordinator','active'),($1,$3,'viewer','active'),($1,$4,'org_admin','suspended'),($5,$6,'org_admin','active'),($7,$8,'org_admin','active')`, [org, staff, viewer, suspended, agency, agencyUser, employer, employerUser]);
    await db.query(`insert into public.candidates(id,organization_id,owner_id,created_by,full_name,email,visibility,current_company)
      select id,org,owner_id,owner_id,'Fixture',id::text||'@example.invalid',visibility,'Fixture employer'
      from (values ($1::uuid,$5::uuid,$7::uuid,'shared'),($2,$5,$7,'personal'),($3,$5,$6,'shared'),($4,$8,$6,'shared')) as c(id,org,owner_id,visibility)`, [shared, personal, outsideBatch, foreign, org, agencyUser, staff, agency]);
    await db.query(`insert into public.candidate_import_jobs(id,organization_id,created_by,request_id,filename,total,pool,state) values ($1,$2,$3,$1,'import.csv',2,'shared','completed')`, [batch, org, staff]);
    await db.query(`insert into public.candidate_import_rows(job_id,row_number,payload,status,candidate_id) values ($1,1,'{}','created',$2),($1,2,'{}','created',$3),($1,3,'{}','created',$4)`, [batch, shared, personal, foreign]);

    await actAs(db, staff);
    await db.query(`select set_config('request.path','/rpc/search_workspace_candidate_pool',false),set_config('request.jwt.claims','{}',false)`);
    await db.query('select public.save_candidate_professional($1,$2)',[shared,{
      experience:'Operated an electric forklift',previous_roles:'Warehouse supervisor',previous_companies:'Fixture Logistics'
    }]);
    const result = await workspace(org, { company: 'Fixture employer' });
    assert.equal(result.count, 2);
    assert.deepEqual(result.rows.map(row=>row.id).sort(), [shared, personal].sort());
    assert.equal((await workspace(org, { company: 'missing' })).count, 0);
    for (const filter of [{experience_query:'FORKLIFT'},{previous_role:'supervisor'},{company_scope:'previous',company:'Fixture Logistics'}]) {
      assert.deepEqual((await workspace(org,filter)).rows.map(row=>row.id),[shared]);
    }
    assert.equal((await workspace(org,{role:'supervisor'})).count,0);
    assert.equal((await workspace(org,{experience_query:'%'})).count,0);
    assert.equal((await db.query('select public.search_candidate_pool($1)->>\'count\' as count', [org])).rows[0].count, '0');
    assert.deepEqual((await db.query('select id from public.candidates')).rows, []);

    await db.exec('reset role');
    await db.query("insert into public.candidate_source_links values ($1,'civi','one-card',$2),($1,'civi','wrong-organization',$3)", [org, outsideBatch, foreign]);
    await db.query('update auth.users set email=$2,email_confirmed_at=now() where id=$1',[suspended,`${shared}@example.invalid`]);
    await db.query('update auth.users set email=$2,email_confirmed_at=now() where id=$1',[viewer,`${outsideBatch}@example.invalid`]);
    await actAs(db, suspended);
    assert.equal((await db.query("select public.accept_my_candidate_search_consent('2026-12-04') as accepted")).rows[0].accepted, true);
    await actAs(db, viewer);
    assert.equal((await db.query("select public.accept_my_candidate_search_consent('2026-12-04') as accepted")).rows[0].accepted, true);
    await actAs(db, staff);
    assert.deepEqual((await workspace(org)).rows.map(row=>row.id).sort(), [shared, personal, outsideBatch].sort());
    assert.equal((await db.query('select public.search_candidate_pool($1)->>\'count\' as count', [org])).rows[0].count, '0');
    assert.deepEqual((await db.query('select id from public.candidates')).rows, []);

    await db.exec('reset role');
    await db.query("update public.candidates set city='טמרה',phone=case when id=$2 then '0500000000' else phone end,experience_years=5 where id=any($1::uuid[])",[[shared,personal,outsideBatch,foreign],shared]);
    await db.query("with extra as (insert into public.candidates(organization_id,owner_id,full_name,email,city,visibility,experience_years) select $1,$2,'Synthetic '||n,'city-test-'||n||'@example.invalid','טמרה','shared',5 from generate_series(1,64) n returning id) insert into public.candidate_source_links select $1,'civi',id::text,id from extra",[org,staff]);
    await actAs(db, staff);
    const expectedCity = await workspace(org,{city:'טמרה',pool:'all',sort_by:'created_at',page_size:'20'});
    assert.equal(expectedCity.count,67);
    for (const [page,size] of [[1,20],[2,20],[3,20],[4,7]]) {
      assert.deepEqual(await anonymousResidence(' טמרה ',page),{total:67,rows:Array(size).fill({experience_band:'four-to-six'})});
    }
    for (const [page,size,length] of [[1,50,50],[2,50,17],[1,70,67],[1,100,67],[2,70,0]]) {
      assert.deepEqual(await residenceWindow('טמרה',page,null,size),{total:67,rows:Array(length).fill({experience_band:'four-to-six'})});
    }
    assert.deepEqual(await anonymousResidence('חיפה'),{total:0,rows:[]});
    await db.exec('reset role');
    await db.query("update public.candidates set headline='נהג משאית' where id in ($1,$2)",[shared,foreign]);
    await db.query("update public.candidates set previous_roles='נהג חלוקה' where id=$1",[outsideBatch]);
    await db.query("update public.candidates set city='חיפה',headline='נהג' where organization_id=$1 and full_name='Synthetic 64'",[org]);
    await actAs(db, staff);
    const combined=(city,role)=>db.query('select public.search_good_job_anonymous_residence($1,1,$2) as result',[city,role]).then(({rows})=>rows[0].result);
    assert.deepEqual(await combined('טמרה','נהג'),{total:2,rows:Array(2).fill({experience_band:'four-to-six'})});
    assert.deepEqual(await combined('חיפה','נהג'),{total:1,rows:[{experience_band:'four-to-six'}]});
    assert.deepEqual(await combined('טמרה','חשמלאי'),{total:0,rows:[]});
    await assert.rejects(anonymousResidence('טמ%'),error=>error.code==='22023');
    for (const unauthorized of [viewer,suspended,agencyUser,employerUser]) {
      await actAs(db, unauthorized);
      await assert.rejects(anonymousResidence('טמרה'),error=>error.code==='42501');
      await assert.rejects(combined('טמרה','נהג'),error=>error.code==='42501');
      await assert.rejects(residenceWindow('טמרה',1,'נהג',100),error=>error.code==='42501');
    }
    await db.exec('reset role; set role anon');
    await assert.rejects(anonymousResidence('טמרה'),error=>error.code==='42501');

    await db.exec('reset role');
    await db.query("update public.memberships set role='org_admin' where organization_id=$1 and user_id=$2",[org,staff]);
    const doc=randomUUID();
    await db.query("insert into public.candidate_documents(id,organization_id,candidate_id,object_path,label,uploaded_by) values ($1,$2,$3,$4,'QA resume.txt',$5)",[doc,org,shared,org+'/'+shared+'/qa-employers.txt',staff]);
    await db.query("update public.candidates set previous_companies='Existing Ltd' where id=$1",[shared]);
    await actAs(db,staff);
    const add=(values)=>db.query('select public.add_cv_employers($1,$2) as added',[doc,values]).then(({rows})=>rows[0].added);
    assert.equal(await add(['Existing-Ltd','Employer QA','employer qa']),1);
    assert.equal(await add(['Employer QA']),0);
    assert.equal((await workspace(org,{company:'Employer QA',company_scope:'previous'})).count,1);
    assert.equal((await workspace(org,{company:'Employer QA',company_scope:'current'})).count,0);
    assert.equal((await workspace(org,{company:'Existing Ltd'})).count,1);
    for(const user of [viewer,agencyUser,suspended]){
      await actAs(db,user);
      await assert.rejects(add(['External write']),/Not permitted|CV_EMPLOYER_ACCESS_REQUIRED/);
    }

    await actAs(db, viewer);
    assert.equal((await workspace(org)).count, 0);
    await assert.rejects(db.query('select public.search_good_job_workspace_pool($1)', [org]), /Not permitted/);

    for (const [user, tenant] of [[agencyUser, agency], [employerUser, employer], [suspended, null]]) {
      await actAs(db, user);
      if (tenant) assert.equal((await workspace(tenant)).count, 0);
      await assert.rejects(workspace(org), /Not permitted/);
      await assert.rejects(workspace(org,{previous_role:'supervisor'}), /Not permitted/);
      assert.deepEqual((await db.query('select id from public.candidates where id=$1', [shared])).rows, []);
      const card = await db.query('select public.read_organization_candidate($1) as card', [shared]);
      assert.equal(card.rows[0].card, null);
      const linkedCard = await db.query('select public.read_organization_candidate($1) as card', [outsideBatch]);
      assert.equal(linkedCard.rows[0].card, null);
    }
  } finally {
    await db.close();
  }
});
