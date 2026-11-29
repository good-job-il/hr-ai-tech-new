import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {actAs,testDatabase} from './support/database.mjs';

test('registered accounts list follows the admin metric and denies other roles',async()=>{
 const pg=await testDatabase();
 try {
  const [admin,first,second,employer,pending,markedTest,reservedTest,deleted]=Array.from({length:8},()=>randomUUID());
  await pg.query(`insert into auth.users(id,email,raw_user_meta_data,created_at) values
    ($1,'admin@example.invalid','{"account_type":"admin"}','2026-01-05'),
    ($2,'first@recruiting-fixture.local','{"account_type":"candidate","full_name":"First"}','2026-01-03 22:15:00+00'),
    ($3,'second@recruiting-fixture.local','{"account_type":"candidate","full_name":"second@recruiting-fixture.local"}','2026-01-03'),
    ($4,'employer@recruiting-fixture.local','{"account_type":"employer","contact_phone":"+12025550101"}','2026-01-04'),
    ($5,'pending@recruiting-fixture.local','{"account_type":"candidate"}','2026-01-04'),
    ($6,'marked@recruiting-fixture.local','{"account_type":"candidate"}','2026-01-04'),
    ($7,'reserved@example.invalid','{"account_type":"candidate"}','2026-01-04'),
    ($8,'deleted@recruiting-fixture.local','{"account_type":"candidate"}','2026-01-04')`,[admin,first,second,employer,pending,markedTest,reservedTest,deleted]);
  await pg.query('update auth.users set email_confirmed_at=now() where id in ($1,$2,$3,$4,$5,$6)',[first,second,employer,markedTest,reservedTest,deleted]);
  await pg.query(`update auth.users set raw_app_meta_data='{"is_test":true}' where id=$1`,[markedTest]);
  await pg.query('update auth.users set deleted_at=now() where id=$1',[deleted]);
  await pg.query('insert into public.platform_admins values ($1)',[admin]);
  await pg.exec('set role anon');
  await assert.rejects(pg.query('select * from public.platform_registered_candidate_accounts()'),{code:'42501'});
  const names=day=>pg.query('select * from public.platform_candidate_registration_names($1)',[day]);
  await assert.rejects(names('2026-01-04'),{code:'42501'});
  await assert.rejects(pg.query('select * from public.verified_candidate_registrations'),{code:'42501'});
  assert.equal(Number((await pg.query('select public.public_registered_candidate_count() as count')).rows[0].count),2);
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
  assert.deepEqual(rows.map(row=>[Number(row.verified_count),Number(row.pending_count)]),[[1,0],[1,0]]);
  assert.deepEqual((await pg.query('select * from public.platform_registered_candidate_accounts(1)')).rows,[rows[1]]);
  assert.deepEqual((await names('2026-01-04')).rows,[{display_name:'First',email_verified:true}]);
  assert.deepEqual((await names('2026-01-03')).rows,[{display_name:'',email_verified:true}]);
  assert.deepEqual((await names('2026-01-06')).rows,[]);
  await pg.exec('reset role');
  assert.equal(Number((await pg.query('select count(*) as count from auth.users')).rows[0].count),8);
 } finally {await pg.close();}
});
