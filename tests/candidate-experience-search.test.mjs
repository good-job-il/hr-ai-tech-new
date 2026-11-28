import test from 'node:test';
import assert from 'node:assert/strict';
import { candidateExperienceMatch } from '../lib/candidate-experience-match.mjs';
import { actAs, testDatabase } from './support/database.mjs';

test('experience excerpts select the matching sentence in Hebrew and English', () => {
  assert.equal(candidateExperienceMatch('ניהול מלאי. ניהול צוות לילה בסניף. הדרכת עובדים.', ' צוות לילה '), 'ניהול צוות לילה בסניף.');
  assert.equal(candidateExperienceMatch('Retail operations. Led a NIGHT SHIFT. Inventory.', 'night shift'), 'Led a NIGHT SHIFT.');
  assert.equal(candidateExperienceMatch('Warehouse.\nInventory and receiving.', 'inventory'), 'Inventory and receiving.');
  assert.equal(candidateExperienceMatch('Available for a night shift.', 'weekends'), '');
});

test('experience is filtered before pagination and within organization permissions', async () => {
  const db = await testDatabase();
  const owner = '07500000-0000-4000-8000-000000000001';
  const recruiter = '07500000-0000-4000-8000-000000000002';
  const outsider = '07500000-0000-4000-8000-000000000003';
  try {
    await db.query('insert into auth.users(id) values($1),($2),($3)', [owner, recruiter, outsider]);
    await actAs(db, owner);
    const org = (await db.query("select create_organization('Experience QA','agency') id")).rows[0].id;
    await db.query("select set_member_role($1,$2,'recruitment_coordinator')", [org, recruiter]);
    await actAs(db, outsider);
    const foreign = (await db.query("select create_organization('Other experience QA','agency') id")).rows[0].id;
    await db.exec('reset role');
    const add = (orgId, ownerId, name, experience, visibility, employer = 'Retail QA') => db.query(
      "insert into candidates(organization_id,owner_id,full_name,email,experience,visibility,current_company) values($1,$2,$3,$4,$5,$6,$7)",
      [orgId, ownerId, name, `${name.replaceAll(' ', '-')}@example.invalid`, experience, visibility, employer],
    );
    for (let i = 0; i < 26; i++) {
      await add(org, owner, `Public ${String(i).padStart(2, '0')}`, 'ניהול צוות לילה. Supervises a NIGHT SHIFT.', 'shared');
    }
    await add(org, owner, 'Private', 'ניהול צוות לילה', 'personal');
    await add(org, recruiter, 'Other employer', 'ניהול צוות לילה', 'shared', 'Logistics QA');
    await add(org, recruiter, 'Unrelated', 'Warehouse management', 'shared');
    await add(foreign, outsider, 'Foreign', 'ניהול צוות לילה', 'shared');
    const search = async (filters, page = 0) => (await db.query('select search_candidate_pool($1,$2,$3) result', [org, filters, page])).rows[0].result;
    await actAs(db, recruiter);
    const filters = { experience_text: ' צוות לילה ', company: 'Retail QA' };
    const first = await search(filters);
    const second = await search(filters, 1);
    assert.equal(first.count, 26);
    assert.equal(first.rows.length, 25);
    assert.deepEqual(second.rows.map(row => row.full_name), ['Public 25']);
    assert.equal(candidateExperienceMatch(second.rows[0].experience, filters.experience_text), 'ניהול צוות לילה.');
    assert.equal((await search({ experience_text: 'night shift' })).count, 26);
    assert.equal((await search({ experience_text: '%' })).count, 0);
    assert.equal((await search({ experience_text: ' ' })).count, 28);
    await actAs(db, owner);
    assert.equal((await search(filters)).count, 27);
  } finally {
    await db.close();
  }
});
