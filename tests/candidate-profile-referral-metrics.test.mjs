import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {actAs,testDatabase} from './support/database.mjs';
import {candidateRolePriority} from '../lib/candidate-role-priority.mjs';
import {referralEmail} from '../lib/referral-email.mjs';

test('preferred roles are private and prioritize titles on word boundaries',async()=>{
  const pg=await testDatabase();
  try{
    const [a,b]=[randomUUID(),randomUUID()];
    await pg.query('insert into auth.users(id) values($1),($2)',[a,b]);
    await pg.query("insert into candidate_profiles(user_id,full_name) values($1,'Fixture A'),($2,'Fixture B')",[a,b]);
    await actAs(pg,a);
    await pg.query("insert into candidate_preferred_roles values($1,'Data Analyst',array['Dispatcher'])",[a]);
    assert.equal((await pg.query('select primary_role from candidate_preferred_roles')).rows[0].primary_role,'Data Analyst');
    await actAs(pg,b);
    assert.deepEqual((await pg.query('select * from candidate_preferred_roles')).rows,[]);
    await assert.rejects(pg.query("insert into candidate_preferred_roles values($1,'Other','{}')",[a]),/row-level security/);
    const roles={primary_role:'Data Analyst',additional_roles:['Dispatcher']};
    assert.equal(candidateRolePriority('Senior Data Analyst',roles),2);
    assert.equal(candidateRolePriority('Dispatcher',roles),1);
    assert.equal(candidateRolePriority('Data Analysts',roles),0);
  }finally{await pg.close()}
});

test('platform metrics count registration and verification dates separately and deduplicate browsers',async()=>{
  const pg=await testDatabase();
  try{
    const [admin,candidate,visitor]=[randomUUID(),randomUUID(),randomUUID()];
    await pg.query("insert into auth.users(id,email,created_at,email_confirmed_at,raw_user_meta_data) values ($1,'pilot-admin@fixture.invalid','2026-12-12',null,'{}'),($2,'qa@metrics.fixture','2026-12-12T22:10Z','2026-12-14T09:00Z','{\"account_type\":\"candidate\"}')",[admin,candidate]);
    await pg.query('insert into platform_admins(user_id) values($1)',[admin]);
    await pg.query("insert into organizations(name,kind,created_at) values('Fixture','agency','2026-12-13T08:00Z')");
    await pg.query("insert into platform_public_visit_days values ('2026-12-13',$1),('2026-12-14',$1)",[visitor]);
    await actAs(pg,candidate);
    await assert.rejects(pg.query("select platform_registration_metrics('2026-12-13','2026-12-14')"),{code:'42501'});
    await actAs(pg,admin);
    const {result}=(await pg.query("select platform_registration_metrics('2026-12-13','2026-12-13') result")).rows[0];
    assert.equal(result.candidate_signups,1);
    assert.equal(result.candidate_verifications,0);
    assert.equal(result.organization_signups,1);
    const {result:both}=(await pg.query("select platform_registration_metrics('2026-12-13','2026-12-14') result")).rows[0];
    assert.equal(both.candidate_verifications,1);
    assert.equal(both.unique_browsers,1);
  }finally{await pg.close()}
});

test('referral draft escapes user input and links to the protected presentation and full brand URL',()=>{
  const id=randomUUID();
  const draft=referralEmail({lang:'he',jobTitle:'QA\nRole',summary:'<script>unsafe</script>',signature:'Recruiter',presentation:id});
  assert.equal(draft.subject.includes('\n'),false);
  assert.match(draft.html,/&lt;script&gt;unsafe/);
  assert.ok(draft.html.includes('https://www.hr-ai.tech/client-portal?presentation='+id));
  assert.match(draft.html,/<td bgcolor="#EEE9FC" align="center"[^>]*><a href=/);
  const logo=draft.html.indexOf('https://www.hr-ai.tech/brand-hr-v1.png');
  const website=draft.html.indexOf('<a href="https://www.hr-ai.tech/" dir="ltr"');
  const slogan=draft.html.indexOf('מגלים כישרון בין השורות');
  assert.ok(logo>=0 && logo<website && website<slogan);
  assert.match(draft.html,/>https:\/\/www\.hr-ai\.tech\/<\/a>/);
  assert.match(draft.text,/מגלים כישרון בין השורות/);
});
