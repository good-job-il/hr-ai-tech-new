import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {actAs,testDatabase} from './support/database.mjs';

test('Organization administrators archive selected candidates and can restore them without losing their records',async()=>{
  const pg=await testDatabase();
  try{
    const [admin,recruiter,outsider,otherOrg,first,second,foreign]=Array.from({length:7},randomUUID);
    const org='9ebb58cd-1ebb-41bd-9b6f-07883551cac9';
    for(const id of [admin,recruiter,outsider])await pg.query('insert into auth.users(id,email) values ($1,$2)',[id,id+'@example.invalid']);
    await pg.query("insert into organizations(id,name,kind) values($1,'Archive fixture','agency'),($2,'Other fixture','agency')",[org,otherOrg]);
    await pg.query("insert into memberships(organization_id,user_id,role) values ($1,$2,'org_admin'),($1,$3,'recruitment_coordinator'),($4,$5,'org_admin')",[org,admin,recruiter,otherOrg,outsider]);
    await pg.query("insert into candidates(id,organization_id,owner_id,created_by,full_name,email,visibility) values ($1,$2,$3,$3,'Archive fixture one','archive-one@fixture.invalid','shared'),($4,$2,$3,$3,'Archive fixture two','archive-two@fixture.invalid','shared'),($5,$6,$7,$7,'Other fixture','archive-other@fixture.invalid','shared')",[first,org,admin,second,foreign,otherOrg,outsider]);
    await pg.query("insert into candidate_source_links(organization_id,source_system,source_candidate_id,candidate_id) values ($1,'civi','archive-fixture-one',$2),($1,'civi','archive-fixture-two',$3)",[org,first,second]);
    await pg.exec('set role anon');
    await assert.rejects(pg.query('select set_organization_candidate_archived($1,$2,true)',[org,[first]]),{code:'42501'});
    await actAs(pg,recruiter);
    await assert.rejects(pg.query('select set_organization_candidate_archived($1,$2,true)',[org,[first]]),{code:'42501'});
    await assert.rejects(pg.query('select * from organization_candidate_archive($1)',[org]),{code:'42501'});
    await actAs(pg,admin);
    assert.equal((await pg.query('select read_organization_candidate($1) as card',[first])).rows[0].card.id,first);
    await assert.rejects(pg.query('select set_organization_candidate_archived($1,$2,true)',[org,[first,foreign]]),{code:'22023'});
    assert.equal((await pg.query('select * from organization_candidate_archive($1)',[org])).rows.length,0);
    const poolCount=async()=>(await pg.query("select (search_workspace_candidate_pool($1,'{}',0)->>'count')::int as count",[org])).rows[0].count;
    assert.equal(await poolCount(),2);
    const archive=async(ids,enabled)=>(await pg.query('select set_organization_candidate_archived($1,$2,$3) as count',[org,ids,enabled])).rows[0].count;
    assert.equal(await archive([first,second,second],true),2);
    assert.equal(await archive([first,second],true),0);
    assert.equal(await poolCount(),0);
    assert.equal((await pg.query('select read_organization_candidate($1) as card',[first])).rows[0].card,null);
    assert.equal((await pg.query('select id from candidates where id=$1',[second])).rows.length,0);
    assert.deepEqual((await pg.query('select id from organization_candidate_archive($1) order by id',[org])).rows.map(r=>r.id),[first,second].sort());
    await actAs(pg,outsider);
    await assert.rejects(pg.query('select * from organization_candidate_archive($1)',[org]),{code:'42501'});
    await actAs(pg,admin);
    assert.equal(await archive([first],false),1);
    assert.equal(await poolCount(),1);
    assert.equal((await pg.query('select read_organization_candidate($1) as card',[first])).rows[0].card.full_name,'Archive fixture one');
    await pg.exec('reset role');
    assert.equal((await pg.query("select count(*)::int as count from management_audit where entity_id=any($1) and action in ('candidate_archived','candidate_restored')",[[first,second]])).rows[0].count,3);
  }finally{await pg.close();}
});
