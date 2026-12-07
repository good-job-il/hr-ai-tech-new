import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {actAs,testDatabase} from './support/database.mjs';

test('authorized exact-card attachments leave candidate discovery and tenant isolation intact', async () => {
  const db = await testDatabase();
  const [owner, outsider, org, externalOrg, candidate] = Array.from({length: 5}, randomUUID);
  const path = `${org}/${candidate}/cv.pdf`;
  const attach = (organization, uploader, objectPath) => db.query(
    "insert into public.candidate_documents(organization_id,candidate_id,object_path,label,uploaded_by) values($1,$2,$3,'CV.pdf',$4)",
    [organization,candidate,objectPath,uploader],
  );
  try {
    await db.query("insert into auth.users(id,email) values($1,'owner@fixture.local'),($2,'outsider@fixture.local')",[owner,outsider]);
    await db.query("insert into public.organizations(id,name,kind) values($1,'Agency','agency'),($2,'Outside','agency')",[org,externalOrg]);
    await db.query("insert into public.memberships(organization_id,user_id,role) values($1,$2,'org_admin'),($3,$4,'org_admin')",[org,owner,externalOrg,outsider]);
    await db.query("insert into public.candidates(id,organization_id,owner_id,created_by,full_name,email,visibility) values($1,$2,$3,$3,'Private candidate','private@fixture.local','shared')",[candidate,org,owner]);

    await actAs(db,owner);
    await db.query("select set_config('request.path','/object/organization-cvs',false)");
    await db.query("insert into storage.objects(bucket_id,name) values('organization-cvs',$1)",[path]);
    await assert.rejects(db.query("insert into storage.objects(bucket_id,name) values('organization-cvs',$1)",[`${org}/invalid/cv.pdf`]), /row-level security/);
    await db.query("select set_config('request.path','/candidate_documents',false)");
    assert.deepEqual((await db.query('select id from public.candidates where id=$1',[candidate])).rows,[]);
    await assert.rejects(attach(externalOrg,owner,`${externalOrg}/${candidate}/cv.pdf`), /row-level security/);
    await assert.rejects(attach(org,outsider,path), /row-level security/);
    await attach(org,owner,path);
    assert.deepEqual((await db.query('select object_path from public.candidate_documents')).rows,[{object_path:path}]);

    await actAs(db,outsider);
    await assert.rejects(attach(org,outsider,`${org}/${candidate}/other.pdf`), /row-level security/);
    await assert.rejects(db.query("insert into storage.objects(bucket_id,name) values('organization-cvs',$1)",[`${org}/${candidate}/other.pdf`]), /row-level security/);
    assert.deepEqual((await db.query('select object_path from public.candidate_documents')).rows,[]);
  } finally {
    await db.close();
  }
});
