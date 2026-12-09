import assert from 'node:assert/strict';
import test from 'node:test';
import { organizationAnonymousProfile } from '../lib/organization-anonymous-profile.mjs';

test('organization preview returns professional codes and discards identifying fields and raw text', () => {
  const row = organizationAnonymousProfile({
    id:'private-id', full_name:'Example Person', phone:'0500000000', email:'person@example.test',
    headline:'נהג משאית', experience_years:5,
    experience:'נהיגה ותפעול משאית, הובלה ושינוע סחורות. תפעול מלגזה בסביבת מחסן והפצה. person@example.test',
    previous_roles:'נהג משאית; מלגזן ועובד לוגיסטי\\nExample Person 0500000000',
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
