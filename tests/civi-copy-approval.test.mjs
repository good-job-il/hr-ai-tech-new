import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {actAs,testDatabase} from './support/database.mjs';

test('an authorized organization member can approve a checked Civi package once without copying data', async () => {
  const db = await testDatabase();
  const [org, other, coordinator, outsider, platformAdmin, viewer] = Array.from({length: 6}, randomUUID);
  const counts = {candidates:1,staff:0,clients:0,jobs:1,referrals:1,events:1,workHistory:1,documents:1};
  const hash = '12'.repeat(32);
  const approve = (tenant, values=counts) => db.query('select public.approve_civi_copy($1,$2,$3) as id',[tenant,hash,values]).then(({rows})=>rows[0].id);
  try {
    await db.query("insert into auth.users(id,email) select id,id::text||'@example.invalid' from unnest($1::uuid[]) id",[[coordinator,outsider,platformAdmin,viewer]]);
    await db.query("insert into public.organizations(id,name,kind) values ($1,'Migration agency','agency'),($2,'Other agency','agency')",[org,other]);
    await db.query("insert into public.memberships(organization_id,user_id,role) values ($1,$2,'recruitment_coordinator'),($1,$3,'viewer'),($4,$5,'org_admin')",[org,coordinator,viewer,other,outsider]);
    await db.query('insert into public.platform_admins(user_id) values($1)',[platformAdmin]);

    await actAs(db, coordinator);
    await assert.rejects(approve(org,{...counts,manifest:'source.csv'}),/INVALID_APPROVAL/);
    await assert.rejects(approve(org,{...counts,documents:-1}),/INVALID_APPROVAL/);
    const id = await approve(org);
    assert.equal(await approve(org),id);
    await assert.rejects(approve(other),{code:'42501'});
    await assert.rejects(db.query('select * from public.civi_copy_approvals'),{code:'42501'});
    for (const user of [outsider,platformAdmin,viewer]) {
      await actAs(db,user);
      await assert.rejects(approve(org),{code:'42501'});
    }

    await db.exec('reset role');
    assert.deepEqual((await db.query('select id,approved_by,counts from public.civi_copy_approvals')).rows,[{id,approved_by:coordinator,counts}]);
    assert.equal((await db.query("select count(*)::int as count from public.management_audit where action='copy_approved'")).rows[0].count,1);
    assert.equal((await db.query('select count(*)::int as count from public.candidates')).rows[0].count,0);
  } finally {
    await db.close();
  }
});
