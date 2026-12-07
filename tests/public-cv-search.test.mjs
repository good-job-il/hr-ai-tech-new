import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {actAs, testDatabase} from './support/database.mjs';
import {catalog, cvSummarySuggestions, publicCvKeywordGroups} from '../lib/public-cv-search.mjs';
import {parseCvText} from '../lib/cv-autofill.mjs';
import {roles} from '../lib/career-taxonomy.mjs';

test('public CV suggestions use approved professional codes in both languages', () => {
  for (const text of [
    'Jane Doe\nEmail: jane@fixture.local\nWork Experience\nWarehouse manager at Google\nEducation\nB.Sc in Math\nSkills\nExcel and SQL',
    'יעל דוגמה\nEmail: jane@fixture.local\nניסיון תעסוקתי\nמנהל מחסן בחברת Google\nהשכלה\nתואר ראשון\nכישורים\nאקסל ו-SQL',
  ]) {
    assert.deepEqual(cvSummarySuggestions(parseCvText(text)), {
      previous_role_codes: ['warehouse-manager'], skill_codes: ['excel', 'sql'],
      employer_codes: ['google'], education_code: 'bachelor',
    });
  }
  for (const search of ['data analysis Excel','ניתוח נתונים אקסל']) {
    const groups = publicCvKeywordGroups(search);
    assert(groups[0].includes('role:data-analyst'));
    assert(groups[1].includes('role:data-analyst'));
    assert(groups[2].includes('skill:excel'));
  }
});

test('public CV directory returns approved fields and protects employer-filtered results', async () => {
  const db = await testDatabase();
  const ids = Array.from({length: 5}, randomUUID);
  const row = {role_code: 'data-analyst', region_code: 'center', experience_band: 'one-to-three',
    skill_codes: ['excel','sql'], education_code:'bachelor'};
  const search = async (groups, mode = 'all', {region = null, experience = null, skill = null, employer = null, education = null} = {}) =>
    (await db.query('select public.search_anonymous_candidate_cvs($1::jsonb,$2,$3,$4,$5,$6,$7) as result',
      [JSON.stringify(groups),mode,region,experience,skill,employer,education])).rows[0].result;
  const publish = (version = '2026-12-08-public-cv-v1', skills = ['excel','sql']) => db.query(
    'select public.publish_my_candidate_cv_summary($1,$2,$3,$4::text[],$5::text[],$6::text[],$7,$8)',
    ['data-analyst', 'center', 'one-to-three', ['warehouse-manager'], skills, ['google'], 'bachelor', version]);
  const guest = () => db.exec("reset role; select set_config('request.jwt.claim.sub','',false); set role anon");
  try {
    for (const [kind, codes] of [['role', roles.map(r => r.id)], ['skill', Object.keys(catalog.skills)],
      ['education', Object.keys(catalog.education)], ['employer', Object.keys(catalog.employers)]]) {
      const result = await db.query('select public.public_cv_allowed_codes($1) as codes', [kind]);
      assert.deepEqual(result.rows[0].codes.sort(), codes.sort());
    }
    for (const [index, id] of ids.entries()) {
      await db.query(`insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
        values($1,$2,$3,'{"account_type":"candidate","full_name":"Private Candidate","contact_phone":"+12025550101"}')`,
        [id, 'person'+index+'@fixture.local', index === 4 ? null : new Date()]);
    }
    await actAs(db, ids[0]);
    await assert.rejects(publish('2026-12-07-public-v1'), /PUBLIC_CV_CONSENT_REQUIRED/);
    await assert.rejects(publish(undefined, ['person0@fixture.local']), /INVALID_PUBLIC_CV_CODES/);
    await db.query("select public.publish_my_candidate_public_summary('data-analyst','center','one-to-three','2026-12-07-public-v1')");
    await guest();
    assert.deepEqual(await search(publicCvKeywordGroups('Excel')), []);
    assert.deepEqual(await search(publicCvKeywordGroups('מנתח נתונים')), [{...row, skill_codes: [], education_code: null}]);
    await assert.rejects(publish(), /permission denied/);
    await assert.rejects(db.query('select public.my_candidate_public_cv_summary()'), /permission denied/);
    await assert.rejects(db.query('select * from public.candidate_public_summaries'), /permission denied/);
    await actAs(db, ids[4]);
    await assert.rejects(publish(), /VERIFIED_CANDIDATE_REQUIRED/);
    await actAs(db, ids[0]);
    await publish();
    await actAs(db, ids[3]);
    assert.equal((await db.query('select public.my_candidate_public_cv_summary() as summary')).rows[0].summary, null);
    await guest();
    assert.deepEqual(await search(publicCvKeywordGroups('מנהל מחסן אקסל')), [row]);
    assert.deepEqual(await search(publicCvKeywordGroups('Data analysis Excel')), [row]);
    assert.deepEqual(await search(publicCvKeywordGroups('SQL zzunknown'), 'all'), []);
    assert.deepEqual(await search(publicCvKeywordGroups('SQL zzunknown'), 'any'), [row]);
    assert.deepEqual(await search([], 'all', {skill:'excel', education:'bachelor', region:'center', experience:'one-to-three'}), [row]);
    assert.deepEqual(await search([], 'all', {skill:'excel', education:'master'}), []);
    assert.deepEqual(await search([], 'all', {employer:'google'}), []);
    assert.deepEqual(await search(publicCvKeywordGroups('Google')), []);
    assert.deepEqual(await search([{}]), []);
    assert.deepEqual(await search([]), []);
    for (const id of ids.slice(1,3)) {
      await actAs(db,id);
      await publish();
    }
    await guest();
    assert.deepEqual(await search([], 'all', {employer:'google', education:'bachelor'}), [{...row, skill_codes:[], education_code:null}]);
  } finally {
    await db.close();
  }
});
