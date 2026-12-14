import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {actAs,testDatabase} from './support/database.mjs';

test('pool discovery, dates, page size and staff actions stay within authorization', async()=>{
  const db=await testDatabase();
  const [org,foreign,admin,reviewer,viewer,outsider,shared,restricted,job,foreignJob]=Array.from({length:10},randomUUID);
  const one=async(sql,params=[])=>(await db.query(sql,params)).rows[0]?.value;
  const pool=(filters,page=0)=>one('select public.search_workspace_candidate_pool($1,$2,$3) as value',[org,filters,page]);
  const request=(candidate,position,member)=>one('select public.request_candidate_staff_review($1,$2,$3,$4) as value',[candidate,position,member,'Internal QA']);
  try {
    await db.query("insert into auth.users(id,email,email_confirmed_at) select i,i::text||'@fixture.invalid',now() from unnest($1::uuid[]) i",[[admin,reviewer,viewer,outsider]]);
    await db.query("insert into public.organizations(id,name,kind) values($1,'Primary QA','agency'),($2,'Other QA','agency')",[org,foreign]);
    await db.query("insert into public.memberships(organization_id,user_id,role) values ($1,$2,'org_admin'),($1,$3,'recruitment_coordinator'),($1,$4,'viewer'),($5,$6,'org_admin')",[org,admin,reviewer,viewer,foreign,outsider]);
    await db.query('insert into public.platform_admins(user_id) values($1)',[admin]);
    await db.query("insert into public.jobs(id,organization_id,title,location,description,type) values ($1,$2,'Driver','Center','Test','full-time'),($3,$4,'Other job','Center','Test','full-time')",[job,org,foreignJob,foreign]);
    await db.query(`insert into public.candidates(id,organization_id,created_by,owner_id,full_name,email,visibility,headline,experience_years,source_updated_at,created_at)
      values($1,$3,$4,$4,'Shared QA','shared@fixture.invalid','shared','Truck driver',4,'2025-02-14','2026-12-01'),
      ($2,$3,$4,$4,'Private QA','private@fixture.invalid','personal','Other specialist',2,'2025-03-20','2025-02-01')`,[shared,restricted,org,admin]);
    await db.query(`insert into public.candidates(organization_id,created_by,owner_id,full_name,email,visibility,headline,source_updated_at)
      select $1,$2,$2,'Fixture '||i,'fixture-'||i||'@fixture.invalid','shared','Driver','2025-02-14'
      from generate_series(1,22) i`,[org,admin]);
    await db.query("update public.candidates set desired_employment_scope='part-time', search_status='looking' where id=$1",[shared]);
    await actAs(db,admin);
    assert.equal((await pool({job_title:'driver',status:'looking',desired_employment_scope:'part-time'})).count,1);
    assert.equal((await pool({job_title:'driver',status:'looking',desired_employment_scope:'full-time'})).count,0);
    assert.equal((await pool({job_title:'driver',status:'not_looking',desired_employment_scope:'part-time'})).count,0);
    const filters={page_size:'20',job_title:'driver',source_updated_since:'2025-02-14',source_updated_until:'2025-02-14',sort_by:'relevance',sort_direction:'desc'};
    const first=await pool(filters),last=await pool(filters,1);
    assert.equal(first.count,23);assert.equal(first.rows.length,20);assert.equal(last.rows.length,3);
    assert.equal(new Set([...first.rows,...last.rows].map(row=>row.id)).size,23);
    assert.equal((await pool({...filters,page_size:'50'})).rows.length,23);
    assert.deepEqual(await pool({...filters,count_only:'true'}),{count:23,rows:[]});
    assert.equal((await pool({job_title:'driver',created_after:'2026-11-30T00:00:00Z',experience_min:'4'})).count,1);
    await db.query(`insert into public.candidates(organization_id,created_by,owner_id,full_name,email,visibility,headline,city)
      select $1,$2,$2,'Role fixture '||i,'role-fixture-'||i||'@fixture.invalid','shared',
        case i when 1 then 'Accountant' when 2 then 'Truck Driver' when 3 then 'Truck Driver Assistant'
          when 4 then '  truck driver  ' when 23 then '' else 'Dispatcher' end,
        case i when 4 then 'South' else 'North' end
      from generate_series(1,23) i`,[org,admin]);
    const roleFilters={query:'Role fixture',city:'North',page_size:'20',sort_by:'headline'};
    for(const direction of ['asc','desc']){
      const sorted={...roleFilters,sort_direction:direction};
      const firstPage=await pool(sorted,0),lastPage=await pool(sorted,1);
      assert.equal(firstPage.count,22);
      assert.equal(firstPage.rows.length,20);
      assert.equal(lastPage.rows.length,2);
      assert.equal(firstPage.rows[0].headline,direction==='asc'?'Accountant':'Truck Driver Assistant');
      assert.equal(lastPage.rows.at(-1).headline,'');
    }
    const exact=await pool({...roleFilters,headline_exact:' truck driver '});
    assert.deepEqual(exact.rows.map(row=>row.headline),['Truck Driver']);
    await db.query('select public.add_candidate_internal_note($1,$2)',[shared,'Team note']);
    assert.deepEqual(await one('select public.candidate_pool_note_counts($1,array[$2]::uuid[]) as value',[org,shared]),{[shared]:1});
    await db.query('insert into public.candidate_shortlist_items(organization_id,user_id,candidate_id,job_id) values($1,$2,$3,$4)',[org,admin,shared,job]);
    await assert.rejects(db.query('insert into public.candidate_shortlist_items(organization_id,user_id,candidate_id,job_id) values($1,$2,$3,$4)',[org,admin,shared,foreignJob]),/row-level security/);
    const task=await request(shared,job,reviewer);
    assert.equal(await request(shared,job,reviewer),task);
    await assert.rejects(request(shared,foreignJob,reviewer),/NOT_PERMITTED/);
    await assert.rejects(request(restricted,job,reviewer),/NOT_PERMITTED/);
    await assert.rejects(request(shared,job,viewer),/NOT_PERMITTED/);
    await assert.rejects(db.query("update public.recruitment_tasks set done=true where id=$1",[task]),/STAFF_REVIEW_FEEDBACK_REQUIRED/);
    await assert.rejects(db.query('select public.submit_candidate_staff_review($1,$2)',[task,'Sender impersonation']),/NOT_PERMITTED/);
    await actAs(db,reviewer);
    assert.equal((await pool(filters)).count,0);
    assert.equal((await db.query('select id from public.candidate_shortlist_items')).rows.length,0);
    assert.equal((await db.query('select task_id from public.candidate_staff_reviews')).rows.length,1);
    await db.query('select public.submit_candidate_staff_review($1,$2)',[task,'Ready for next step']);
    await assert.rejects(db.query('select public.submit_candidate_staff_review($1,$2)',[task,'Duplicate']),/NOT_PERMITTED/);
    assert.equal(await one('select done as value from public.recruitment_tasks where id=$1',[task]),true);
    await actAs(db,outsider);
    assert.equal((await db.query('select task_id from public.candidate_staff_reviews')).rows.length,0);
    assert.deepEqual(await one('select public.candidate_pool_note_counts($1,array[$2]::uuid[]) as value',[org,shared]),{});
    await assert.rejects(request(shared,job,reviewer),/NOT_PERMITTED/);
    await assert.rejects(pool(filters),/Not permitted/);
    await db.exec('reset role; set role anon');
    await assert.rejects(request(shared,job,reviewer),/permission denied/);
  } finally {await db.close()}
});
