import {test} from 'node:test';import assert from 'node:assert/strict';import {testDatabase,actAs} from './support/database.mjs';
test('Platform metric breakdowns require platform admin access and exclude disposable QA jobs',async()=>{const pg=await testDatabase();try{const id='b4000000-0000-4000-8000-000000000001';await pg.query('insert into auth.users(id) values($1)',[id]);await actAs(pg,id);const org=(await pg.query("select create_organization('Real metrics fixture','employer') id")).rows[0].id;await assert.rejects(pg.query("select * from platform_metric_detail('jobs')"));await pg.exec('reset role');await pg.query('insert into platform_admins(user_id) values($1)',[id]);await pg.query("insert into organizations(id,name,kind,is_test) values('b4000000-0000-4000-8000-000000000002','QA fixture','employer',true)");await pg.query("insert into jobs(organization_id,title,location,description,type) values($1,'Public fixture','Israel','SQL Python','full-time'),('b4000000-0000-4000-8000-000000000002','QA hidden','Israel','SQL Python','full-time')",[org]);await actAs(pg,id);const r=(await pg.query("select * from platform_metric_detail('jobs')")).rows;assert.equal(r.length,1);assert.equal(r[0].label,'Real metrics fixture');assert.equal(Number(r[0].total),1);const overview=(await pg.query('select platform_overview() data')).rows[0].data;assert.equal(overview.jobs,1);assert.equal(overview.organizations,1);await assert.rejects(pg.query("select * from platform_metric_detail('unknown')"));}finally{await pg.close()}});

test('Registration detail reconciles with the dashboard using Israeli dates and role restrictions',async()=>{
  const pg=await testDatabase();
  const range=["2026-12-14","2026-12-14"];
  const admin='b5000000-0000-4000-8000-000000000001';
  const ordinary='b5000000-0000-4000-8000-000000000002';
  const list=(metric,offset=0)=>pg.query('select * from platform_registration_metric_details($1,$2,$3,$4)',[metric,...range,offset]);
  try{
    await pg.query('insert into auth.users(id) values($1),($2)',[admin,ordinary]);
    await pg.query('insert into platform_admins(user_id) values($1)',[admin]);
    await pg.exec(`
      insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data,created_at,email_confirmed_at,deleted_at)
      select gen_random_uuid(), address, jsonb_build_object('account_type','candidate','full_name',name), flags::jsonb,
        created::timestamptz, confirmed::timestamptz, removed::timestamptz
      from (values
        ('first@fixture.org','Fixture registration','{}','2026-12-13 22:00Z',null,null),
        ('second@fixture.org','Fixture verification','{}','2026-12-13 21:59Z','2026-12-14 21:59Z',null),
        ('third@fixture.org','Future registration','{}','2026-12-14 22:00Z','2026-12-14 22:00Z',null),
        ('qa@fixture.org','QA flag','{"is_test":true}','2026-12-14 10:00Z','2026-12-14 10:00Z',null),
        ('qa@example.net','QA domain','{}','2026-12-14 10:00Z',null,null),
        ('removed@fixture.org','Removed record','{}','2026-12-14 10:00Z',null,'2026-12-14 11:00Z')
      ) as sample(address,name,flags,created,confirmed,removed);
      insert into public.platform_public_visit_days values
        ('2026-12-13','b5000000-0000-4000-8000-000000000003'),
        ('2026-12-14','b5000000-0000-4000-8000-000000000003'),
        ('2026-12-14','b5000000-0000-4000-8000-000000000004');
      insert into public.organizations(name,kind,created_at)
      values ('Fixture agency','agency','2026-12-14 21:59Z'), ('Future employer','employer','2026-12-14 22:00Z');
    `);
    await pg.exec('set role anon');
    await assert.rejects(list('visitors'),/permission denied/);
    await actAs(pg,ordinary);
    await assert.rejects(list('signups'),/Not permitted/);
    await actAs(pg,admin);
    const metrics=(await pg.query('select platform_registration_metrics($1,$2) as counts',range)).rows[0].counts;
    const signups=(await list('signups')).rows;
    const verifications=(await list('verifications')).rows;
    const organizations=(await list('organizations')).rows;
    const visitors=(await list('visitors')).rows;
    assert.equal(signups.length,metrics.candidate_signups);
    assert.equal(verifications.length,metrics.candidate_verifications);
    assert.equal(organizations.length,metrics.organization_signups);
    assert.equal(Number(visitors[0].visitor_count),metrics.unique_browsers);
    assert.equal(metrics.unique_browsers,2);
    assert.equal(signups[0].display_name,'Fixture registration');
    assert.equal(signups[0].verified_at,null);
    assert.equal(verifications[0].display_name,'Fixture verification');
    assert.ok(verifications[0].verified_at);
    assert.equal(organizations[0].display_name,'Fixture agency');
    assert.equal(organizations[0].organization_kind,'agency');
    assert.equal(Object.hasOwn(signups[0],'email'),false);
    assert.deepEqual((await list('signups',50)).rows,[]);
    await assert.rejects(list('unknown'),/Invalid report parameters/);
  }finally{await pg.close()}
});
