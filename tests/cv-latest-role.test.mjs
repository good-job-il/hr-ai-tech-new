import assert from 'node:assert/strict';
import test from 'node:test';
import {latestRoleFromExperience,isOriginalResumeLabel} from '../lib/cv-latest-role.mjs';
import {randomUUID} from 'node:crypto';
import {actAs,testDatabase} from './support/database.mjs';
import {parseCvText} from '../lib/cv-autofill.mjs';

test('selects the most recent dated role regardless of source order',()=>{
  const source='ניסיון תעסוקתי\nמחסנאי – מעסיק א 2020–2024\nניהול מלאי.\nנהג משאית – מעסיק ב2025-2026\nנהיגה ותפעול משאית.\nהשכלה\nתעודה';
  assert.deepEqual(latestRoleFromExperience(parseCvText(source).experience),
    {title:'נהג משאית',details:'נהיגה ותפעול משאית.'});
  assert.deepEqual(latestRoleFromExperience('Driver at First 2021–present\n• Truck driving\nDriver at Second 2023–2024\n• Deliveries'),
    {title:'Driver',details:'Truck driving'});
});

test('skips conflicting chronology, missing details and non-resume documents',()=>{
  assert.equal(latestRoleFromExperience('Driver at First 2021–2024\nTruck driving\nDriver at Second 2021–2024\nDeliveries'),null);
  assert.equal(latestRoleFromExperience('Driver at First 2021–2024'),null);
  assert.equal(latestRoleFromExperience('Driver at First 2021–2024\nTruck driving\n2025–2026\nDispatching'),null);
  assert.equal(isOriginalResumeLabel('קורות חיים מקוריים'),true);
  assert.equal(isOriginalResumeLabel(' קורות חיים ממותגים HR AI'),false);
  assert.equal(isOriginalResumeLabel('רישיון נהיגה'),false);
});


test('attachment-scoped writes reject another organization and do not replace either existing field',async()=>{
  const db=await testDatabase();
  const [org,foreign,owner,outsider,candidate,document]=Array.from({length:6},randomUUID);
  const attach=()=>db.query('select public.fill_candidate_latest_role_from_cv($1,$2,$3) as saved',
    [document,'Truck driver','Truck driving']);
  try{
    await db.query('insert into auth.users(id) values($1),($2)',[owner,outsider]);
    await db.query("insert into public.organizations(id,name,kind) values($1,'QA Agency','agency'),($2,'QA Other','agency')",[org,foreign]);
    await db.query("insert into public.memberships(organization_id,user_id,role) values($1,$2,'org_admin'),($3,$4,'org_admin')",[org,owner,foreign,outsider]);
    await db.query("insert into public.candidates(id,organization_id,owner_id,created_by,full_name,email) values($1,$2,$3,$3,'QA Candidate','qa@fixture.invalid')",[candidate,org,owner]);
    await db.query('insert into public.candidate_documents(id,organization_id,candidate_id,object_path,label,uploaded_by) values($1,$2,$3,$4,$5,$6)',
      [document,org,candidate,org+'/'+candidate+'/resume.pdf','CV.pdf',owner]);
    await actAs(db,outsider);
    await assert.rejects(attach(),/CV_ROLE_ACCESS_REQUIRED/);
    await actAs(db,owner);
    assert.equal((await attach()).rows[0].saved,true);
    assert.equal((await attach()).rows[0].saved,false);
    await db.exec('reset role');
    await db.query("update public.candidates set latest_role_title='Manual title',latest_role_details='' where id=$1",[candidate]);
    await actAs(db,owner);
    assert.equal((await attach()).rows[0].saved,false);
    await db.exec('reset role');
    assert.deepEqual((await db.query('select latest_role_title,latest_role_details from public.candidates where id=$1',[candidate])).rows,
      [{latest_role_title:'Manual title',latest_role_details:''}]);
    assert.equal((await db.query("select count(*)::integer as count from public.management_audit where entity_id=$1 and action='cv_latest_role_filled'",[candidate])).rows[0].count,1);
  }finally{await db.close()}
});
