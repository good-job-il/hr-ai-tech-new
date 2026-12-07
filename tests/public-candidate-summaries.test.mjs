import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {exactCareerRole, matchingPublicRoleCodes, roles} from '../lib/career-taxonomy.mjs';
import {regions} from '../lib/job-regions.mjs';
import {actAs, testDatabase} from './support/database.mjs';

test('typed public role queries resolve only controlled taxonomy codes', () => {
  assert.equal(exactCareerRole('  Bookkeeper  '), 'accountant');
  assert.equal(exactCareerRole('מנהל/ת מחסן'), 'warehouse-manager');
  assert.equal(exactCareerRole('warehouse manager'), 'warehouse-manager');
  assert.equal(exactCareerRole('מנה'), null);
  assert.equal(exactCareerRole(''), null);
  assert.deepEqual(matchingPublicRoleCodes('מנהל מחסן'), ['warehouse-manager']);
  assert.deepEqual(matchingPublicRoleCodes('warehouse'), ['warehouse','warehouse-manager']);
  assert.deepEqual(matchingPublicRoleCodes('warehouse unavailable'), []);
  assert.deepEqual(matchingPublicRoleCodes('warehouse unavailable', 'any'), ['warehouse','warehouse-manager']);
  assert.deepEqual(matchingPublicRoleCodes('   '), []);
});

test('public summary accepts only the role and region codes offered in the UI', async () => {
  const sql = await readFile(new URL('../supabase/migrations/104_public_candidate_summaries.sql', import.meta.url), 'utf8');
  for (const [column, codes] of [['role_code', roles.map(r => r.id)], ['region_code', regions.map(r => r.key)]]) {
    const constraint = sql.match(new RegExp(column + " in \\(([^)]+)\\)"))[1];
    assert.deepEqual([...constraint.matchAll(/'([a-z-]+)'/g)].map(match => match[1]).sort(), codes.sort());
  }
});

test('anonymous search requires separate consent and only returns the three public fields', async () => {
  const db = await testDatabase();
  const [candidate, other, unverified, employer, flagged, org] = Array.from({length: 6}, randomUUID);
  const search = async (role = 'accountant', region = null) => (await db.query(
    'select public.search_candidate_public_summaries($1,$2) as rows', [role, region])).rows[0].rows;
  const filter = async (roleCodes, region = null, experience = null) => (await db.query(
    'select public.filter_candidate_public_summaries($1::text[],$2,$3) as rows', [roleCodes, region, experience])).rows[0].rows;
  const publish = async (role = 'accountant', region = 'center', version = '2026-12-07-public-v1', experience = 'one-to-three') => db.query(
    'select public.publish_my_candidate_public_summary($1,$2,$3,$4)', [role, region, experience, version]);
  const asGuest = () => db.exec("reset role; select set_config('request.jwt.claim.sub','',false); set role anon");
  const publicRow = {role_code: 'accountant', region_code: 'center', experience_band: 'one-to-three'};
  try {
    await db.query(`insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data,raw_app_meta_data)
      values ($1,'candidate@fixture.local',now(),'{"account_type":"candidate"}','{}'),
             ($2,'other@fixture.local',now(),'{"account_type":"candidate"}','{}'),
             ($3,'pending@fixture.local',null,'{"account_type":"candidate"}','{}'),
             ($4,'employer@fixture.local',now(),'{"account_type":"employer","contact_phone":"+12025550101"}','{}'),
             ($5,'flagged@fixture.local',now(),'{"account_type":"candidate"}','{"is_test":true}')`,
      [candidate, other, unverified, employer, flagged]);
    await db.query("insert into public.organizations(id,name,kind) values($1,'Civi private sample','agency')", [org]);
    await db.query(`insert into public.candidates(organization_id,owner_id,created_by,full_name,email,visibility)
      values($1,$2,$2,'Private Candidate','candidate@fixture.local','shared')`, [org, employer]);
    await actAs(db, candidate);
    await db.query("select public.accept_my_candidate_search_consent('2026-12-04')");
    await asGuest();
    assert.deepEqual(await search(), []);
    assert.deepEqual(await filter(['accountant','warehouse']), []);
    await assert.rejects(publish(), /permission denied/);
    await assert.rejects(db.query('select * from public.candidate_public_summaries'), /permission denied/);
    await assert.rejects(db.query('select public.my_candidate_public_summary()'), /permission denied/);
    for (const actor of [unverified, employer, flagged]) {
      await actAs(db, actor);
      await assert.rejects(publish(), /VERIFIED_CANDIDATE_REQUIRED/);
    }
    await actAs(db, candidate);
    await assert.rejects(publish('accountant', 'center', '2026-12-04'), /PUBLIC_CONSENT_REQUIRED/);
    await assert.rejects(publish('private@email.local'), /check constraint/);
    await assert.rejects(publish('accountant', 'private-street'), /check constraint/);
    await publish();
    assert.deepEqual((await db.query('select public.my_candidate_public_summary() as own')).rows[0].own, publicRow);
    await actAs(db, other);
    assert.equal((await db.query('select public.my_candidate_public_summary() as own')).rows[0].own, null);
    await publish('warehouse','north','2026-12-07-public-v1','seven-plus');
    await asGuest();
    assert.deepEqual(await search(), [publicRow]);
    assert.deepEqual(await search('accountant', 'center'), [publicRow]);
    assert.deepEqual(await search('accountant', 'north'), []);
    assert.deepEqual(await search('cook'), []);
    assert.deepEqual(await search('candidate@fixture.local'), []);
    const warehouse = {role_code:'warehouse',region_code:'north',experience_band:'seven-plus'};
    assert.deepEqual(await filter(['warehouse','accountant']), [warehouse,publicRow]);
    assert.deepEqual(await filter(['warehouse','accountant'], 'north'), [warehouse]);
    assert.deepEqual(await filter(['warehouse','accountant'], null, 'one-to-three'), [publicRow]);
    assert.deepEqual(await filter(['warehouse','accountant'], 'center', 'seven-plus'), []);
    assert.deepEqual(await filter(['warehouse','accountant'], 'north', 'seven-plus'), [warehouse]);
    assert.deepEqual(await filter([]), []);
    assert.deepEqual(await filter(Array(129).fill('warehouse')), []);
    await actAs(db, candidate);
    await publish('accountant', 'north');
    await asGuest();
    assert.deepEqual(await search(), [{...publicRow, region_code: 'north'}]);
  } finally {
    await db.close();
  }
});
