import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {actAs,testDatabase} from './support/database.mjs';
import {publicCvEmployerCode,publicResumeKeywordGroups,publicResumePhrase} from '../lib/public-cv-search.mjs';

test('anonymous resume submissions without separate approval require review of the exact revision', async () => {
  const pg=await testDatabase();
  const [author,admin,outsider,unverified,second,third]=Array.from({length:6},randomUUID);
  const metadata={role_code:'operations-manager',region_code:'center',experience_band:'seven-plus',
    previous_role_codes:['warehouse-manager'],skill_codes:['excel'],employer_codes:['google'],education_code:'bachelor'};
  const document={profile:'ניהול תפעול ולוגיסטיקה',experience:'ניהול תפעול במשך 4 שנים\nInventory planning and route optimization',education:'תואר ראשון',skills:'Excel',languages:'English'};
  const get=async (sql,args)=> (await pg.query(sql,args)).rows[0].result;
  const guest=()=>pg.exec("reset role; select set_config('request.jwt.claim.sub','',false); set role anon");
  const search=(text,employer=null,mode='all')=>get('select public.find_public_anonymous_resumes($1::jsonb,$2,null,null,null,$3,null) result',
    [JSON.stringify(publicResumeKeywordGroups(text)),mode,employer]);
  const doc=key=>get('select public.read_public_anonymous_resume($1) result',[key]);
  const submit=(body=document, meta=metadata)=>pg.query(
    'select public.submit_anonymous_resume($1,$2)',[JSON.stringify(meta),JSON.stringify(body)]);
  const mine=()=>get('select public.my_anonymous_resume() result');
  const queue=()=>get('select public.anonymous_resume_review_queue() result');
  const review=(revision,approve=true)=>pg.query('select public.review_anonymous_resume($1,$2)',[revision,approve]);
  try {
    for(const [i,id] of [author,admin,outsider,unverified,second,third].entries()){
      await pg.query(`insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
      values($1,$2,$3,'{"account_type":"candidate","full_name":"Private Person","contact_phone":"+12025550101"}')`,
      [id,'hr97-'+i+'@fixture.local',i===3?null:new Date()]);
    }
    await pg.query('insert into public.platform_admins(user_id) values($1)',[admin]);
    await guest();
    await assert.rejects(submit(),/permission denied/);
    await assert.rejects(mine(),/permission denied/);
    await assert.rejects(pg.query('select * from public.anonymous_resume_publications'),/permission denied/);
    await actAs(pg,unverified);
    await assert.rejects(submit(),/VERIFIED_CANDIDATE_REQUIRED/);
    await actAs(pg,author);
    for (const bad of ['test@example.com','https://fixture.local/cv','050-111-2222','LinkedIn','name\u200b surname','example.com']) {
      await assert.rejects(submit({...document,experience:bad}),/IDENTIFIERS/);
    }
    await assert.rejects(submit({...document,file_path:'private.pdf'}),/INVALID_ANONYMOUS_RESUME/);
    await assert.rejects(submit(document,{...metadata,private_link:'https://fixture.local'}),/INVALID_ANONYMOUS_RESUME/);
    await assert.rejects(submit({...document,experience:{html:'hidden'}}),/INVALID_ANONYMOUS_RESUME/);
    await assert.rejects(submit({profile:'intro'}),/NEEDS_CONTENT/);
    await assert.rejects(submit(document,{...metadata,skill_codes:['a@fixture.local']}),/INVALID_ANONYMOUS_RESUME/);
    await submit();
    assert.equal((await mine()).status,'pending');
    await pg.exec('reset role');
    const audit=(await pg.query('select consent_version, consented_at, submitted_at from public.anonymous_resume_publications where user_id=$1',[author])).rows[0];
    assert.equal(audit.consent_version,null);
    assert.equal(audit.consented_at,null);
    assert.ok(audit.submitted_at);
    await actAs(pg,outsider);
    assert.equal(await mine(),null);
    await assert.rejects(queue(),/Not permitted/);
    await assert.rejects(review(randomUUID()),/Not permitted/);
    await guest();
    assert.deepEqual(await search('Excel'),[]);
    await actAs(pg,admin);
    const [first]=await queue();
    assert.equal(first.document.experience,document.experience);
    assert(!('employer_codes' in first.metadata) && !('user_id' in first));
    await guest();
    assert.equal(await doc(first.revision),null);
    await actAs(pg,author);
    await submit({...document,experience:document.experience+'\nתכנון הפצה'});
    await actAs(pg,admin);
    await assert.rejects(review(first.revision),/REVIEW_CHANGED/);
    const [replacement]=await queue();
    await review(replacement.revision,false);
    await actAs(pg,author);
    assert.equal((await mine()).status,'changes_requested');
    await submit();
    await actAs(pg,admin);
    const [approved]=await queue();
    await review(approved.revision);
    await guest();
    const [row]=await search('אקסל route');
    assert.equal(row.document_key,approved.revision);
    assert.deepEqual(Object.keys(row).sort(),['document_key','education_code','experience_band','region_code','role_code','skill_codes']);
    assert.deepEqual(await search('אקסל unknownword'),[]);
    assert.equal((await search('Excel unknownword',null,'any')).length,1);
    assert.equal((await doc(row.document_key)).document.experience,document.experience);
    const serialized=JSON.stringify(await doc(row.document_key));
    for (const privateValue of [author,'fixture.local','google','Private Person','12025550101']) assert(!serialized.includes(privateValue));
    assert.deepEqual(await search('Excel','google'),[]);
    for(const actor of [second,third]){
      await actAs(pg,actor);
      await submit();
      await actAs(pg,admin);
      await review((await queue())[0].revision);
    }
    await guest();
    let grouped=await search('Excel','google');
    assert.equal(grouped.length,1);
    assert.equal(grouped[0].document_key,null);
    assert.deepEqual(grouped[0].skill_codes,[]);
    assert.equal(grouped[0].education_code,null);
    await actAs(pg,author);
    await pg.query('select public.withdraw_anonymous_resume()');
    await guest();
    assert.equal(await doc(row.document_key),null);
    assert.equal((await search('Excel')).length,2);
    grouped=await search('Excel','google');
    assert.deepEqual(grouped,[]);

    for (const [id, role_code] of [[second, 'driver'], [third, 'truck-driver']]) {
      await actAs(pg,id);
      await submit({...document,experience:'Planning delivery routes'},{...metadata,role_code});
    }
    await guest();
    assert.deepEqual(await search('נהגים'),[]);
    await actAs(pg,admin);
    for (const {revision} of await queue()) await review(revision);
    await guest();
    assert.deepEqual((await search('נהגים')).map(row => row.role_code),['driver','truck-driver']);
  } finally {
    await pg.close();
  }
});

test('public resume pages cover all eligible rows and keep company results grouped', async () => {
  const pg = await testDatabase();
  const recruiterQuery = [JSON.stringify(publicResumeKeywordGroups('נהגים'))];
  const page = async (number, employer = null, query = recruiterQuery[0]) =>
    (await pg.query("select public.find_public_anonymous_resume_page($1::jsonb,'all',null,null,null,$2,null,$3) as result",
      [query,employer,number])).rows[0].result;
  const advanced = async (clauses, size = 20, number = 1, employer = null, days = null) =>
    (await pg.query("select public.search_published_resume_results($1,null,null,null,$2,null,$3,$4,'relevance',$5,null,null) as result",
      [JSON.stringify(clauses),employer,number,size,days])).rows[0].result;
  const clause = (query,scope='resume',mode='all') => ({groups:publicResumeKeywordGroups(query),scope,mode,phrase:publicResumePhrase(query)});
  try {
    assert.equal(publicCvEmployerCode('גוגל'),'google');
    assert.equal(publicCvEmployerCode(' Google '),'google');
    assert.equal(publicCvEmployerCode('senior developer at Google'),'');
    for (let index = 0; index < 42; index++) {
      const id = randomUUID();
      await pg.query(`insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
        values($1,$2,$3,'{"account_type":"candidate"}')`,[id,'pages-'+index+'@fixture.local',index === 41 ? null : new Date()]);
      await pg.query(`insert into public.anonymous_resume_publications(user_id,status,metadata,document,consent_version)
        values($1,$2,$3,$4,'2026-12-full-anonymous-v1')`,[
        id,index === 40 ? 'pending' : 'published',
        JSON.stringify({role_code:index % 2 ? 'driver' : 'truck-driver',region_code:'center',experience_band:'one-to-three',
          previous_role_codes:[],skill_codes:['excel'],employer_codes:['google'],education_code:'bachelor'}),
        JSON.stringify({profile:'Logistics and route planning',experience:'מקצועות ההפצה והלוגיסטיקה'}),
      ]);
    }
    await pg.exec("reset role; select set_config('request.jwt.claim.sub','',false); set role anon");
    const first=await page(1), second=await page(2);
    assert.equal(first.rows.length,20);
    assert.equal(first.has_more,true);
    assert.equal(second.rows.length,20);
    assert.equal(second.has_more,false);
    assert.deepEqual(await page(3),{rows:[],has_more:false});
    assert.deepEqual(await page(0),{rows:[],has_more:false});
    assert.equal(new Set([...first.rows,...second.rows].map(row=>row.document_key)).size,40);
    assert.deepEqual(await page(1),first);
    assert.equal((await page(1,null,JSON.stringify(publicResumeKeywordGroups('route')))).rows.length,20);
    const company = await page(1,'google','[]');
    assert.equal(company.rows.length,2);
    assert(company.rows.every(row=>row.document_key===null && row.skill_codes.length===0));
    assert.equal(company.has_more,false);
    const legacy = (await pg.query("select public.find_public_anonymous_resumes($1::jsonb,'all') as result",recruiterQuery)).rows[0].result;
    assert.deepEqual(legacy,first.rows.slice(0,12));
    const drivers=await advanced([clause('נהגים')],50);
    assert.equal(drivers.total,40);
    assert.equal(drivers.rows.length,40);
    assert(drivers.rows.every(row=>!('published_at' in row) && !('score' in row)));
    assert.deepEqual(await advanced([clause('route','experience')]),{total:0,rows:[]});
    assert.equal((await advanced([clause('route planning','resume','phrase'),clause('נהגים','roles')],70)).rows.length,40);
    assert.equal((await advanced([clause('route route planning','resume','phrase')])).total,0);
    assert.equal((await advanced([clause('route planning','resume','phrase'),clause('route','experience')],100)).total,0);
    assert.equal((await advanced([clause('נהגים')],20,2,null,7)).rows.length,20);
    const grouped=await advanced([],100,1,'google');
    assert.equal(grouped.total,2);
    assert(grouped.rows.every(row=>row.document_key===null));
    await assert.rejects(advanced([clause('נהגים')],101),/INVALID_RESUME_SEARCH/);
    await assert.rejects(pg.query('select * from public.anonymous_resume_publications'),/permission denied/);
  } finally {
    await pg.close();
  }
});

test('registered employers see only broad role totals across organizations', async () => {
  const pg=await testDatabase();
  const [org,other,employer,agencyMember,candidate,suspended,unverified]=Array.from({length:7},randomUUID);
  const lookup=async codes=>(await pg.query('select public.organization_anonymous_role_matches($1::text[]) result',[codes])).rows[0].result;
  const page=async(codes,number)=>(await pg.query('select public.organization_anonymous_role_page($1::text[],$2) result',[codes,number])).rows[0].result;
  const window=async(codes,number,size)=>(await pg.query('select public.organization_anonymous_role_results($1::text[],$2,$3) result',[codes,number,size])).rows[0].result;
  try {
    for (const [i,actor] of [employer,agencyMember,candidate,suspended,unverified].entries()) {
      await pg.query(`insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
        values($1,$2,$3,'{"account_type":"candidate"}')`,[actor,'person-'+i+'@fixture.local',actor===unverified?null:new Date()]);
    }
    await pg.query("insert into public.organizations(id,name,kind) values($1,'Employer QA','employer'),($2,'Private source QA','agency')",[org,other]);
    await pg.query(`insert into public.memberships(organization_id,user_id,role,status)
      values($1,$3,'org_admin','active'),($2,$4,'org_admin','active'),
        ($1,$5,'viewer','suspended'),($1,$6,'viewer','active')`,[org,other,employer,agencyMember,suspended,unverified]);
    await pg.query(`insert into public.candidates(organization_id,created_by,owner_id,full_name,email,visibility,headline)
      select $1,$2,$2,'Private record '||i,'driver-'||i||'@fixture.local','personal','נהג'
      from generate_series(1,8) i`,[other,agencyMember]);
    await pg.query(`insert into public.candidates(organization_id,created_by,owner_id,full_name,email,visibility,headline)
      values($1,$2,$2,'Duplicate QA','driver-1@fixture.local','personal','Driver'),
        ($1,$2,$2,'Rare QA','rare@fixture.local','personal','Waiter')`,[org,employer]);
    await pg.query("insert into public.candidate_profiles(user_id,full_name,headline) values($1,'Private account','Driver')",[candidate]);
    await actAs(pg,employer);
    assert.deepEqual(await lookup(['driver']),[]);
    await pg.exec('reset role');
    await pg.query("insert into public.career_roles(organization_id,name,created_by) values($1,'נהג',$2)",[other,agencyMember]);
    await pg.query(`insert into public.candidates(organization_id,created_by,owner_id,full_name,email,phone,visibility)
      values($1,$2,$2,'Interest QA','','+12025550133','personal')`,[other,agencyMember]);
    await pg.query(`insert into public.candidate_interests(candidate_id,role_id)
      select c.id,r.id from public.candidates c join public.career_roles r on r.organization_id=c.organization_id
      where c.full_name='Interest QA'`);
    for(const actor of [employer,agencyMember]){
      await actAs(pg,actor);
      assert.deepEqual(await lookup(['driver','waiter']),[{role_code:'driver',size_band:'10–19'}]);
      assert.deepEqual(await lookup(['driver','%%%']),[]);
    }
    await actAs(pg,employer);
    const raw=await pg.query('select id from public.candidates where organization_id=$1',[other]);
    assert.deepEqual(raw.rows,[]);
    for(const actor of [candidate,suspended,unverified]){
      await actAs(pg,actor);
      await assert.rejects(lookup(['driver']),/EMPLOYER_ACCOUNT_REQUIRED/);
      await assert.rejects(window(['driver'],1,100),/EMPLOYER_ACCOUNT_REQUIRED/);
    }
    await pg.exec("reset role; select set_config('request.jwt.claim.sub','',false); set role anon");
    await assert.rejects(lookup(['driver']),/permission denied/);
    await assert.rejects(page(['driver'],1),/permission denied/);
    await pg.exec('reset role');
    await pg.query(`insert into public.candidates(organization_id,created_by,owner_id,full_name,email,visibility,headline,experience_years)
      select $1,$2,$2,'Private fixture '||i,'page-'||i||'@fixture.local','personal','נהג משאית',case when i<=10 then 5 else 2 end
      from generate_series(1,15) i`,[other,agencyMember]);
    await actAs(pg,employer);
    const first=await page(['driver','truck-driver','waiter'],1), second=await page(['driver','truck-driver'],2);
    assert.equal(first.total,25);
    assert.equal(second.total,25);
    assert.equal(first.rows.length,20);
    assert.equal(second.rows.length,5);
    assert.deepEqual(await page(['driver','truck-driver'],3),{total:25,rows:[]});
    const all=[...first.rows,...second.rows];
    assert.deepEqual(await window(['driver','truck-driver'],1,50),{total:25,rows:all});
    assert.deepEqual(await window(['driver','truck-driver'],2,50),{total:25,rows:[]});
    assert.deepEqual(await window(['driver','truck-driver'],1,101),{total:0,rows:[]});
    assert(all.every(row=>Object.keys(row).sort().join(',')==='experience_band,experience_codes,previous_role_codes,role_code,workplace_codes'));
    assert.equal(all.filter(row=>row.role_code==='truck-driver').length,15);
    assert(all.every(row=>row.experience_band===null));
    assert(all.every(row=>row.previous_role_codes.length===0 && row.workplace_codes.length===0 && row.experience_codes.length===0));
    await pg.exec('reset role');
    await pg.query(`update public.candidates set experience='חלוקת סחורה ונהיגה במשאית | Jane Example 050-111-2222',
      current_company='Private Example חברת הפצה',previous_roles='נהג אוטובוס;מחסנאי'
      where organization_id=$1 and email in (select 'page-'||i||'@fixture.local' from generate_series(1,10) i)`,[other]);
    await pg.query(`insert into public.candidates(organization_id,created_by,owner_id,full_name,email,visibility,headline,experience)
      select $1,$2,$2,'Private rare fixture '||i,'extra-'||i||'@fixture.local','personal','נהג משאית',
      case when i=1 then 'ניהול מלאי' else '' end from generate_series(1,5) i`,[other,agencyMember]);
    await actAs(pg,employer);
    const details1=await page(['driver','truck-driver'],1),details2=await page(['driver','truck-driver'],2);
    assert.equal(details1.total,30);
    const details=[...details1.rows,...details2.rows];
    const enriched=details.filter(row=>row.experience_codes.length);
    assert.equal(enriched.length,10);
    assert(enriched.every(row=>row.role_code==='truck-driver' && row.experience_codes.includes('delivery')
      && row.workplace_codes.includes('logistics') && row.previous_role_codes.includes('warehouse')));
    assert(details.every(row=>!row.experience_codes.includes('warehouse')));
    assert(!/Jane Example|Private Example|050-111-2222/.test(JSON.stringify(details)));

    await actAs(pg,candidate);
    await assert.rejects(page(['driver'],1),/EMPLOYER_ACCOUNT_REQUIRED/);

  } finally {
    await pg.close();
  }
});
