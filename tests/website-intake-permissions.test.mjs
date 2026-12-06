import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {actAs,testDatabase} from './support/database.mjs';

test('website intake can be connected, viewed and disabled only within its own organization', async () => {
  const db = await testDatabase();
  const [orgA,orgB,adminA,adminB,staffA,cardA,cardB] = Array.from({length:7},randomUUID);
  const digestA='a'.repeat(64), digestB='b'.repeat(64);
  const set = (org,domain,digest) => db.query('select public.set_website_intake($1,$2,$3)',[org,domain,digest]);
  const setting = org => db.query('select public.website_intake_settings($1) as settings',[org]).then(r=>r.rows[0].settings);
  const list = org => db.query('select id from public.organization_website_intake($1)',[org]).then(r=>r.rows.map(row=>row.id));
  const submit = (org,id,digest) => db.query("select public.submit_website_candidate($1,$2,$3,'Website QA','candidate@example.invalid','Operations','North',$3) as result",[org,id,digest]).then(r=>r.rows[0].result);
  try {
    await db.query("insert into auth.users(id,email) select id,id::text||'@example.invalid' from unnest($1::uuid[]) id",[[adminA,adminB,staffA]]);
    await db.query("insert into public.organizations(id,name,kind) values ($1,'Website A','agency'),($2,'Website B','employer')",[orgA,orgB]);
    await db.query("insert into public.memberships(organization_id,user_id,role) values($1,$2,'org_admin'),($1,$3,'recruitment_coordinator'),($4,$5,'org_admin')",[orgA,adminA,staffA,orgB,adminB]);

    await actAs(db,adminA);
    await set(orgA,'agency.example',digestA);
    assert.deepEqual(await setting(orgA),{domain:'agency.example',active:true});
    await assert.rejects(set(orgB,'agency.example',digestA),{code:'42501'});
    await assert.rejects(setting(orgB),{code:'42501'});
    await assert.rejects(submit(orgA,cardA,digestA),{code:'42501'});

    await actAs(db,adminB);
    await assert.rejects(set(orgB,'employer.example',digestA),{code:'23505'});
    await set(orgB,'employer.example',digestB);
    await db.exec('reset role; set role service_role');
    await assert.rejects(submit(orgA,randomUUID(),digestB),/INTAKE_NOT_CONFIGURED/);
    assert.equal(await submit(orgA,cardA,digestA),'created');
    assert.equal(await submit(orgB,cardB,digestB),'created');

    await actAs(db,staffA);
    assert.deepEqual(await list(orgA),[cardA]);
    assert.deepEqual(await list(orgB),[]);
    await assert.rejects(set(orgA,null,null),{code:'42501'});
    await assert.rejects(setting(orgA),{code:'42501'});
    await actAs(db,adminB);
    assert.deepEqual(await list(orgB),[cardB]);
    assert.deepEqual(await list(orgA),[]);
    await set(orgB,null,null);
    assert.deepEqual(await list(orgB),[cardB]);

    await db.exec('reset role');
    await db.query("update public.memberships set status='suspended' where organization_id=$1 and user_id=$2",[orgA,adminA]);
    await db.exec('set role service_role');
    for (const digest of [digestA,digestB]) {
      assert.equal((await db.query('select public.resolve_website_intake($1) as org',[digest])).rows[0].org,null);
      await assert.rejects(submit(orgA,randomUUID(),digest),/INTAKE_NOT_CONFIGURED/);
    }
  } finally { await db.close(); }
});
