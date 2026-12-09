import {createAnonymousCardActionToken,readAnonymousCardActionToken} from '../lib/anonymous-card-action-token.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { organizationAnonymousProfile } from '../lib/organization-anonymous-profile.mjs';

test('organization preview returns professional codes and discards identifying fields and raw text', () => {
  const row = organizationAnonymousProfile({
    id:'private-id', full_name:'Example Person', phone:'0500000000', email:'person@example.test',
    headline:'נהג משאית', experience_years:5,
    experience:'נהיגה ותפעול משאית, הובלה ושינוע סחורות. תפעול מלגזה בסביבת מחסן והפצה. person@example.test',
    previous_roles:'נהג משאית; מלגזן ועובד לוגיסטי\nExample Person 0500000000',
    previous_companies:'Example Employer', current_company:'Another Example Employer',
  });
  assert.deepEqual(row,{
    role_code:'truck-driver', experience_band:'four-to-six',
    experience_codes:['delivery','truck','warehouse'],
    previous_role_codes:['truck-driver','forklift-logistics'], workplace_codes:['logistics'],
  });
});

test('unknown or missing details produce no guessed or raw information', () => {
  assert.deepEqual(organizationAnonymousProfile({headline:'Example Person', previous_roles:'My employer',experience_years:null}),{
    role_code:null, experience_band:null, experience_codes:[],previous_role_codes:[],workplace_codes:[],
  });
});

test('action references conceal candidate identity and reject wrong users, tampering and expiry', () => {
  const user = 'a0000000-0000-4000-8000-000000000000';
  const candidate = 'b0000000-0000-4000-8000-000000000000';
  const secret = 'test-only-secret';
  const token = createAnonymousCardActionToken(secret,user,candidate,1000);
  assert.ok(token);
  assert.equal(readAnonymousCardActionToken(secret,token,user,1001),candidate);
  assert.ok(!Buffer.from(token,'base64url').includes(Buffer.from(candidate)));
  assert.equal(readAnonymousCardActionToken(secret,token,candidate,1001),null);
  assert.equal(readAnonymousCardActionToken(secret,token,user,3601000),null);
  assert.equal(readAnonymousCardActionToken(secret,(token[0]==='A'?'B':'A')+token.slice(1),user,1001),null);
  assert.notEqual(createAnonymousCardActionToken(secret,user,candidate,1000),token);
});

test('last job details contain controlled descriptions and the source update month only', () => {
  const row = organizationAnonymousProfile({
    source_updated_at:'2026-12-09', updated_at:'2026-11-06T18:20:00Z',
    latest_role_title:'נהג משאית',
    latest_role_details:'נהיגה ותפעול משאית במחסן והפצה. person@example.test',
  });
  assert.equal(row.updated_month,'2026-12');
  assert.equal(row.updated_in_source,true);
  assert.deepEqual(row.latest_role,{role_code:'truck-driver',experience_codes:['truck'],workplace_codes:['logistics']});
  const fallback=organizationAnonymousProfile({
    headline:'נהג משאית',previous_roles:'נהג משאית',updated_at:'2026-11-06T18:20:00Z',
  });
  assert.equal(fallback.latest_role,undefined);
  assert.equal(fallback.updated_month,'2026-11');
  assert.equal(fallback.updated_in_source,false);
});
