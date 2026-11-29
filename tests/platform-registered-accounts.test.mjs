import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {actAs,testDatabase} from './support/database.mjs';

test('registered accounts list follows the admin metric and denies other roles',async()=>{
 const pg=await testDatabase();
 try {
  const [admin,first,second,employer]=Array.from({length:4},()=>randomUUID());
  await pg.exec("alter table auth.users add column created_at timestamptz");
  await pg.query(`insert into auth.users(id,email,raw_user_meta_data,created_at) values
    ($1,'admin@example.invalid','{"account_type":"admin"}','2026-01-05'),
    ($2,'first@example.invalid','{"account_type":"candidate","full_name":"First"}','2026-01-03 22:15:00+00'),
    ($3,'second@example.invalid','{"account_type":"candidate","full_name":"second@example.invalid"}','2026-01-03'),
    ($4,'employer@example.invalid','{"account_type":"employer","contact_phone":"+12025550101"}','2026-01-04')`,[admin,first,second,employer]);
  await pg.query('update auth.users set email_confirmed_at=now() where id=$1',[first]);
  await pg.query('insert into public.platform_admins values ($1)',[admin]);
  await pg.exec('set role anon');
  await assert.rejects(pg.query('select * from public.platform_registered_candidate_accounts()'),{code:'42501'});
  const names=day=>pg.query('select * from public.platform_candidate_registration_names($1)',[day]);
  await assert.rejects(names('2026-01-04'),{code:'42501'});
  await actAs(pg,first);
  await assert.rejects(pg.query('select * from public.platform_registered_candidate_accounts()'),{code:'42501'});
  await assert.rejects(names('2026-01-04'),{code:'42501'});
  await actAs(pg,employer);
  await assert.rejects(pg.query('select * from public.platform_registered_candidate_accounts()'),{code:'42501'});
  await assert.rejects(names('2026-01-04'),{code:'42501'});
  await actAs(pg,admin);
  const rows=(await pg.query('select * from public.platform_registered_candidate_accounts()')).rows;
  const count=(await pg.query("select (public.candidate_population()->>'registered_candidate_accounts')::integer as count")).rows[0].count;
  assert.equal(rows.reduce((sum,row)=>sum+Number(row.verified_count)+Number(row.pending_count),0),count);
  assert.deepEqual(Object.keys(rows[0]),['registration_date','verified_count','pending_count']);
  assert.deepEqual(rows.map(row=>[Number(row.verified_count),Number(row.pending_count)]),[[1,0],[0,1]]);
  assert.deepEqual((await pg.query('select * from public.platform_registered_candidate_accounts(1)')).rows,[rows[1]]);
  assert.deepEqual((await names('2026-01-04')).rows,[{display_name:'First',email_verified:true}]);
  assert.deepEqual((await names('2026-01-03')).rows,[{display_name:'',email_verified:false}]);
  assert.deepEqual((await names('2026-01-06')).rows,[]);
 } finally {await pg.close();}
});
