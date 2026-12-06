import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {test} from 'node:test';
import {receiveWebsiteIntake} from '../lib/website-intake-server.ts';
import {actAs,testDatabase} from './support/database.mjs';

async function listen(handler) {
  const server = createServer(async (input,output) => {
    try {
      const method = input.method;
      const request = new Request(`http://${input.headers.host}${input.url}`,{method,headers:input.headers,
        ...(['GET','HEAD'].includes(method) ? {} : {body:Readable.toWeb(input),duplex:'half'})});
      const response = await handler(request);
      output.writeHead(response.status,Object.fromEntries(response.headers));
      output.end(Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      output.writeHead(500);
      output.end(JSON.stringify({code:error.code??'fixture_error'}));
    }
  });
  await new Promise((done,fail)=>server.listen(0,'127.0.0.1',done).on('error',fail));
  return {url:`http://127.0.0.1:${server.address().port}`,close:()=>new Promise(done=>server.close(done))};
}

const json = (body,status=200) => Response.json(body,{status});
const mapping = {full_name:'contact.name',email:'contact.mail',desired_work_field:'preferences.department',
  desired_work_region:'preferences.area',cv:'files.resume'};
const sha = text=>createHash('sha256').update(text).digest('hex');
const samplePdf = Buffer.from('%PDF-1.4\n% synthetic intake attachment\n%%EOF\n');

test('non-WordPress form submits through HTTP using custom fields with and without a CV', async () => {
  const pg = await testDatabase();
  const [org,anotherOrg,admin,otherAdmin] = Array.from({length:4},randomUUID);
  const token = randomBytes(32).toString('hex');
  const legacyToken = randomBytes(32).toString('hex');
  const fileObjects = new Map();
  let rest,hr,website;
  const previous = [process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SECRET_KEY];
  try {
    await pg.query("insert into auth.users(id,email) select id,id::text||'@example.invalid' from unnest($1::uuid[]) id",[[admin,otherAdmin]]);
    await pg.query("insert into public.organizations(id,name,kind) values($1,'External site QA','agency'),($2,'Other QA','employer')",[org,anotherOrg]);
    await pg.query("insert into public.memberships(organization_id,user_id,role) values($1,$2,'org_admin'),($3,$4,'org_admin')",[org,admin,anotherOrg,otherAdmin]);
    await actAs(pg,admin);
    await pg.query("select public.set_website_intake($1,'wordpress.example',$2)",[org,sha(legacyToken)]);
    await pg.query("select public.save_external_website_intake($1,'external.example',$2,$3)",[org,JSON.stringify(mapping),sha(token)]);
    await assert.rejects(pg.query("select public.save_external_website_intake($1,'other.example',$2,$3)",[anotherOrg,JSON.stringify(mapping),sha(token)]),{code:'42501'});
    await pg.exec('reset role');

    rest = await listen(async req=>{
      const pathname = new URL(req.url).pathname;
      const target = '/storage/v1/object/organization-cvs/';
      if (req.method==='POST' && pathname.startsWith(target)) {
        const path = decodeURIComponent(pathname.slice(target.length));
        const upload = Buffer.from(await req.arrayBuffer());
        await pg.query("insert into storage.objects(bucket_id,name) values('organization-cvs',$1)",[path]);
        fileObjects.set(path,upload);
        return json({Key:`organization-cvs/${path}`});
      }
      if (req.method==='DELETE' && pathname==='/storage/v1/object/organization-cvs') {
        const {prefixes} = await req.json();
        for (const path of prefixes) {
          fileObjects.delete(path);
          await pg.query("delete from storage.objects where bucket_id='organization-cvs' and name=$1",[path]);
        }
        return json([]);
      }
      const name = pathname.split('/').at(-1);
      const args = await req.json();
      const calls = {
        resolve_external_website_intake:['digest'],resolve_website_intake:['digest'],
        record_external_website_intake:['digest','expected_org','receipt','has_cv','endpoint'],
        submit_website_candidate_v2:['expected_org','submission','digest','candidate_name','candidate_email','work_field','work_region','fingerprint','cv_path','cv_label','candidate_phone','contact_form'],
      };
      if (!Object.hasOwn(calls,name)) return json({code:'unexpected_request'},404);
      const keys = calls[name];
      await pg.exec('set role service_role');
      try { return json((await pg.query(`select public.${name}(${keys.map((_,i)=>`$${i+1}`).join(',')}) as result`,keys.map(key=>args[key]??null))).rows[0].result); }
      finally { await pg.exec('reset role'); }
    });
    process.env.NEXT_PUBLIC_SUPABASE_URL=rest.url;
    process.env.SUPABASE_SECRET_KEY='local-testing-key';
    hr = await listen(req=>receiveWebsiteIntake(req,new URL(req.url).pathname.endsWith('/webhook')?'webhook':'api'));

    website = await listen(async req=>{
      if(req.method==='GET') return new Response(`<form action="/apply" method="post" enctype="multipart/form-data">
        <input name="applicant"><input name="address" type="email"><input name="department">
        <input name="area"><input name="resume" type="file"><button>Apply</button></form>`,{headers:{'Content-Type':'text/html'}});
      const original = await req.formData();
      const to = new URL(req.url).searchParams.get('method')==='api'?'api':'webhook';
      const file = original.get('resume');
      const attachment = file instanceof File ? {filename:file.name,base64:Buffer.from(await file.arrayBuffer()).toString('base64')} : null;
      const body = to==='api' ? {full_name:original.get('applicant'),email:original.get('address'),desired_work_field:original.get('department'),desired_work_region:original.get('area'),cv:attachment}
        :{contact:{name:original.get('applicant'),mail:original.get('address')},preferences:{department:original.get('department'),area:original.get('area')},files:{resume:attachment},ignored_job_id:randomUUID()};
      return fetch(`${hr.url}/${to}`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json',
        'Idempotency-Key':String(original.get('request')), ...(original.get('test')?{'X-HR-Intake-Test':'1'}:{})},body:JSON.stringify(body)});
    });
    assert.match(await fetch(website.url).then(r=>r.text()),/<form action="\/apply"/);
    const submit = async (method, label, {cv=false,dryRun=false,repeat=label}={}) => {
      const form = new FormData();
      for (const [key,value] of Object.entries({applicant:`External QA ${label}`,address:`${label}@example.invalid`,department:'תפעול',area:'השרון',request:repeat})) form.set(key,value);
      if(cv) form.set('resume',new Blob([samplePdf],{type:'application/pdf'}),'synthetic.pdf');
      if(dryRun) form.set('test','1');
      const result = await fetch(`${website.url}/apply?method=${method}`,{method:'POST',body:form});
      return {status:result.status, body: await result.json()};
    };
    assert.deepEqual(await submit('webhook','webhook-dry',{dryRun:true,cv:true}),{status:200,body:{code:'test_passed'}});
    await actAs(pg,admin);
    const tested = (await pg.query('select public.external_website_intake_settings($1) as settings',[org])).rows[0].settings;
    assert.equal(tested.last_receipt,'test_passed');
    assert.equal(tested.last_receipt_has_cv,true);
    assert.equal(tested.last_receipt_endpoint,'webhook');
    assert.equal(Object.hasOwn(tested,'token_digest'),false);
    await pg.exec('reset role');

    for(const method of ['api','webhook']) {
      for(const cv of [false,true]) {
        const key = `${method}-${cv?'with':'without'}`;
        assert.equal((await submit(method,key,{cv})).status,201);
      }
    }
    assert.equal((await submit('webhook','webhook-with',{cv:true})).status,200);
    const cards = (await pg.query('select organization_id,desired_work_field,desired_work_region from public.candidates')).rows;
    assert.equal(cards.length,4);
    for (const card of cards) assert.deepEqual(card,{organization_id:org,desired_work_field:'תפעול',desired_work_region:'השרון'});
    const docs = (await pg.query('select object_path from public.candidate_documents')).rows;
    assert.equal(docs.length,2);
    assert.equal(fileObjects.size,2);
    for (const doc of docs) assert.deepEqual(fileObjects.get(doc.object_path),samplePdf);
    assert.equal((await pg.query('select count(*)::int n from public.candidate_placements')).rows[0].n,0);
    async function wordpressSubmission(email, phone, values) {
      const body = new FormData();
      for (const [name, value] of Object.entries({full_name:'Synthetic QA', email, phone, ...values})) body.set(name,value);
      return fetch(hr.url + '/api', {
        method:'POST', body,
        headers:{Authorization:'Bearer ' + legacyToken, 'Idempotency-Key':randomUUID()},
      });
    }
    const contactEmail = 'wordpress-contact@example.invalid';
    const jobsEmail = 'wordpress-jobs@example.invalid';
    const contact = {form_type:'contact'};
    const jobs = {desired_work_field:'תפעול', desired_work_region:'השרון'};
    assert.equal((await wordpressSubmission(contactEmail,'+1 202 555 0102',contact)).status,201);
    assert.equal((await wordpressSubmission(jobsEmail,'+1 202 555 0103',jobs)).status,201);
    assert.equal((await wordpressSubmission(contactEmail,'+1 202 555 0104',contact)).status,200);
    assert.equal((await wordpressSubmission('invalid-phone@example.invalid','555',contact)).status,400);
    assert.equal((await wordpressSubmission('missing-preferences@example.invalid','+1 202 555 0105',{})).status,400);
    const contacts = (await pg.query(
      'select email,phone,desired_work_field,desired_work_region from public.candidates where email=any($1) order by email',
      [[contactEmail,jobsEmail]],
    )).rows;
    assert.deepEqual(contacts,[
      {email:contactEmail,phone:'+1 202 555 0102',desired_work_field:null,desired_work_region:null},
      {email:jobsEmail,phone:'+1 202 555 0103',desired_work_field:'תפעול',desired_work_region:'השרון'},
    ]);
    await actAs(pg,otherAdmin);
    assert.equal((await pg.query('select * from public.organization_website_intake($1)',[org])).rowCount,0);
    await assert.rejects(pg.query('select public.external_website_intake_settings($1)',[org]),{code:'42501'});
    await actAs(pg,admin);
    await pg.query('select public.disconnect_external_website_intake($1)',[org]);
    assert.equal((await pg.query('select public.website_intake_settings($1) as settings',[org])).rows[0].settings.active,true);
    await pg.exec('reset role');
    assert.equal((await submit('webhook','revoked')).status,401);
  } finally {
    await Promise.all([website?.close(),hr?.close(),rest?.close()]);
    for (const [index,key] of ['NEXT_PUBLIC_SUPABASE_URL','SUPABASE_SECRET_KEY'].entries()) {
      if (previous[index]===undefined) delete process.env[key];
      else process.env[key]=previous[index];
    }
    await pg.close();
  }
});
