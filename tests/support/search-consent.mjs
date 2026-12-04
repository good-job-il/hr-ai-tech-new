import {randomUUID} from 'node:crypto';
import {actAs} from './database.mjs';

export async function acceptSearchConsentForFixtures(db, emails, resumeAs) {
  for (const email of emails) {
    const candidate = randomUUID();
    await db.exec('reset role');
    await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [candidate,email]);
    await actAs(db,candidate);
    await db.query("select public.accept_my_candidate_search_consent('2026-12-04')");
  }
  await actAs(db,resumeAs);
}
