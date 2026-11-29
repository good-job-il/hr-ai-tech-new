import test from 'node:test';
import assert from 'node:assert/strict';
import {actAs,testDatabase} from './support/database.mjs';

test('employment matching cannot combine employers or cross organizations; saved searches and drafts stay scoped',async()=>{
 const db=await testDatabase();
 const owner='07600000-0000-4000-8000-000000000001';
 const outsider='07600000-0000-4000-8000-000000000002';
 const one=async(sql,params=[]) => (await db.query(sql,params)).rows[0];
 try{
   await db.query('insert into auth.users(id) values($1),($2)',[owner,outsider]);
   await actAs(db,owner);
   const org=(await one("select create_organization('Workbench QA','agency') id")).id;
   const job=(await one("insert into jobs(organization_id,title,location,description,type) values($1,'Shift manager','Holon','Warehouse shift management','full-time') returning id",[org])).id;
   const candidate=(await one("insert into candidates(organization_id,owner_id,full_name,email,visibility,experience) values($1,$2,'Synthetic QA','workbench@example.invalid','shared','Warehouse. Night shift management.') returning id",[org,owner])).id;
   await db.query("insert into candidate_work_history(candidate_id,company,job_title,started_on,ended_on,duties) values($1,'Retail A','Shift manager','2024-01-01','2025-03-01','Loading and receiving.'),($1,'Retail B','Shift manager','2024-01-01',null,'Night shift management.')",[candidate]);
   const search=async(filters)=>(await one('select search_candidate_pool($1,$2,0) result',[org,filters])).result;
   assert.equal((await search({work_company:'Retail A',work_duties:'Night shift'})).count,0);
   const relevant=await search({work_company:'Other; Retail B',work_title:'Shift manager',work_duties:'night shift',work_since:'2025-04-01',work_months:'12'});
   assert.equal(relevant.rows[0].matched_work.company,'Retail B');
   assert.equal((await search({field_terms:'Forklift; night shift',field_scope:'duties',field_logic:'any'})).count,1);
   assert.equal((await search({field_terms:'Forklift; night shift',field_scope:'duties',field_logic:'all'})).count,0);
   assert.equal((await search({field_terms:'night shift',field_scope:'duties',field_logic:'none'})).count,0);
   await db.query('insert into job_candidate_shortlist(job_id,candidate_id) values($1,$2)',[job,candidate]);
   assert.equal((await search({shortlist_job:job})).count,1);
   await db.query('update job_candidate_shortlist set review_requested=true where job_id=$1 and candidate_id=$2',[job,candidate]);
   await db.query("select record_shortlist_review($1,$2,'Internal review only')",[job,candidate]);
   assert.equal((await one('select review_note from job_candidate_shortlist')).review_note,'Internal review only');
   const placement=(await one("insert into candidate_placements(organization_id,candidate_id,job_id,created_by) values($1,$2,$3,$4) returning id",[org,candidate,job,owner])).id;
   assert.equal((await search({unassigned_job:job})).count,0);
   await db.query('insert into recruitment_review_marks(organization_id,record_id,manual) values($1,$2,true)',[org,placement]);
   assert.equal((await one('select count(*)::integer count from recruitment_review_marks')).count,1);
   const saved=(await one("insert into candidate_saved_filters(organization_id,user_id,name,filters,job_id,checked_at) values($1,$2,'Night shift',jsonb_build_object('experience_text','Night shift'),$3,now()-interval '1 day') returning id",[org,owner,job])).id;
   const matches=(await one('select recruiter_saved_search_activity($1) result',[saved])).result;
   assert.equal(matches.count,1);
   await db.query('select recruiter_saved_search_activity($1,$2)',[saved,matches.through]);
   assert.equal((await one('select recruiter_saved_search_activity($1) result',[saved])).result.count,0);
   await db.query("insert into organization_job_working_copies(organization_id,kind,name,fields) values($1,'draft','Synthetic draft','{}')",[org]);
   assert.equal((await one('select recruitment_referral_report($1,$2,null,null) result',[org,job])).result.waiting,0);
   await actAs(db,outsider);
   assert.equal((await one('select count(*)::integer count from candidate_work_history')).count,0);
   assert.equal((await one('select count(*)::integer count from job_candidate_shortlist')).count,0);
   assert.equal((await one('select count(*)::integer count from organization_job_working_copies')).count,0);
   assert.equal((await one('select count(*)::integer count from recruitment_review_marks')).count,0);
   await assert.rejects(db.query('insert into recruitment_review_marks(organization_id,record_id,manual) values($1,$2,true)',[org,placement]),/row-level security/);
   await assert.rejects(db.query('select recruiter_saved_search_activity($1)',[saved]),/Search unavailable/);
   await assert.rejects(db.query('select recruitment_referral_report($1)',[org]),/Not permitted/);
 }finally{await db.close();}
});
