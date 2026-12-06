import assert from 'node:assert/strict';
import {createHash,createHmac,randomBytes,randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {jobBoardAddress,receiveJobBoardMail} from '../lib/job-board-mail.mjs';
import {jobShare} from '../lib/job-sharing.mjs';
import {jobApplicationSource,mergeJobSourceRows} from '../lib/application-sources.mjs';
import {actAs,testDatabase} from './support/database.mjs';

test('two signed board email events reuse one organization candidate and placement', async () => {
  const pg = await testDatabase();
  try {
    const [org,otherOrg,admin,otherAdmin,job,otherJob] = Array.from({length:6},randomUUID);
    await pg.query("insert into auth.users(id,email) select id,id::text||'@example.invalid' from unnest($1::uuid[]) id",[[admin,otherAdmin]]);
    await pg.query("insert into public.organizations(id,name,kind) values($1,'QA agency','agency'),($2,'QA employer','employer')",[org,otherOrg]);
    await pg.query("insert into public.memberships(organization_id,user_id,role) values($1,$2,'org_admin'),($3,$4,'org_admin')",[org,admin,otherOrg,otherAdmin]);
    await pg.query("insert into public.jobs(id,organization_id,title,location,description,type) values($1,$2,'QA applicant','QA','Synthetic test','full-time'),($3,$4,'Other QA','QA','Synthetic test','full-time')",[job,org,otherJob,otherOrg]);

    const config = {
      domain:'receiving.example.invalid',
      addressKey:randomBytes(32).toString('hex'),
      signingSecret:'whsec_'+randomBytes(32).toString('base64'),
    };
    const requestTime = Date.now();
    function request(jobId, board, from, delivery, validSignature=true) {
      const target = jobBoardAddress(jobId,board,config);
      const body = JSON.stringify({type:'email.received',data:{email_id:delivery,to:[target],from}});
      const id = 'msg_'+randomUUID();
      const time = String(Math.floor(requestTime/1000));
      const signature = createHmac('sha256',Buffer.from(config.signingSecret.slice(6),'base64'))
        .update(id+'.'+time+'.'+body).digest('base64');
      return new Request('http://localhost/api/job-board-mail/receive',{method:'POST',body,headers:{
        'svix-id':id,'svix-timestamp':time,'svix-signature':'v1,'+(validSignature ? signature : 'invalid'),
      }});
    }
    async function persist(mail) {
      const {rows} = await pg.query('select public.receive_job_board_mail($1,$2,$3,$4,$5) as status',
        [mail.job,mail.delivery,mail.board,mail.email,mail.name]);
      return rows[0].status;
    }
    const first = randomUUID();
    const second = randomUUID();
    const send = (jobId,board,from,delivery,validSignature) =>
      receiveJobBoardMail(request(jobId,board,from,delivery,validSignature),config,persist,requestTime);
    const sender = 'Maya QA <maya.qa@example.invalid>';
    assert.equal((await send(job,'alljobs',sender,first,false)).status,401);
    assert.deepEqual(await (await send(job,'alljobs',sender,first)).json(),{status:'received'});
    await pg.query("update public.candidate_placements set status='interview' where job_id=$1",[job]);
    assert.deepEqual(await (await send(job,'drushim','Second name <Maya.QA@example.invalid>',second)).json(),{status:'received'});
    assert.deepEqual(await (await send(job,'drushim',sender,second)).json(),{status:'replayed'});
    const read = (jobId) => pg.query(`
      select p.board_sources,p.status,c.full_name,c.email,c.organization_id
      from public.candidate_placements p join public.candidates c on c.id=p.candidate_id where p.job_id=$1`,[jobId]);
    const expected = {board_sources:['alljobs','drushim'],status:'interview',full_name:'Maya QA',email:'maya.qa@example.invalid',organization_id:org};
    assert.deepEqual((await read(job)).rows,[expected]);
    assert.deepEqual(await (await send(otherJob,'alljobs',sender,randomUUID())).json(),{status:'received'});
    assert.deepEqual((await read(otherJob)).rows,[{...expected,board_sources:['alljobs'],status:'submitted',organization_id:otherOrg}]);

    await actAs(pg,otherAdmin);
    assert.deepEqual((await read(job)).rows,[]);
    assert.equal((await pg.query('select public.can_copy_job_board_addresses($1) as allowed',[job])).rows[0].allowed,false);
    await assert.rejects(pg.query("select public.receive_job_board_mail($1,$2,'alljobs','x@example.invalid','X')",[job,randomUUID()]),{code:'42501'});
    await actAs(pg,admin);
    assert.equal((await pg.query('select public.can_copy_job_board_addresses($1) as allowed',[job])).rows[0].allowed,true);
    await assert.rejects(pg.query("update public.candidate_placements set board_sources='{}' where job_id=$1",[job]),{code:'42501'});
    await pg.exec('reset role');
    await pg.query("update public.jobs set status='closed' where id=$1",[job]);
    assert.deepEqual(await (await send(job,'jobmaster',sender,randomUUID())).json(),{status:'inactive'});
  } finally {
    await pg.close();
  }
});
test('JOBSAI and a tracked WhatsApp application show one scoped placement with both sources and its PDF', async () => {
  const pg=await testDatabase();
  try {
    const [org,otherOrg,admin,otherAdmin,job,otherJob,delivery,attachment,receipt]=Array.from({length:9},randomUUID);
    const email='candidate.hr66@example.invalid';
    // One valid PDF page with a synthetic CV line. Storage metadata models the provider upload.
    const pageContent='BT /F1 16 Tf 40 760 Td (HR-66 synthetic candidate CV) Tj ET';
    const objects=[
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      '<< /Length '+pageContent.length+' >>\nstream\n'+pageContent+'\nendstream',
    ];
    let pdfText='%PDF-1.4\n';
    const offsets=objects.map((object,index)=>{
      const offset=pdfText.length;
      pdfText+=(index+1)+' 0 obj\n'+object+'\nendobj\n';
      return offset;
    });
    const crossReference=pdfText.length;
    pdfText+='xref\n0 6\n0000000000 65535 f \n'
      +offsets.map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')
      +'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+crossReference+'\n%%EOF\n';
    const pdf=Buffer.from(pdfText);
    const path=org+'/'+delivery+'/'+attachment+'.pdf';
    await pg.query("insert into auth.users(id,email) select id,id::text||'@example.invalid' from unnest($1::uuid[]) id",[[admin,otherAdmin]]);
    await pg.query("insert into public.organizations(id,name,kind) values($1,'HR66 QA','agency'),($2,'Other QA','employer')",[org,otherOrg]);
    await pg.query("insert into public.memberships(organization_id,user_id,role) values($1,$2,'org_admin'),($3,$4,'org_admin')",[org,admin,otherOrg,otherAdmin]);
    await pg.query("insert into public.jobs(id,organization_id,title,location,description,type,is_public) values($1,$2,'HR66 QA','QA','Synthetic job','full-time',true),($3,$4,'Other QA','QA','Synthetic job','full-time',true)",[job,org,otherJob,otherOrg]);
    const config={domain:'receiving.example.invalid',addressKey:randomBytes(32).toString('hex'),
      signingSecret:'whsec_'+randomBytes(32).toString('base64'),jobsAiDirectSenderVerified:true};
    const now=Date.now();
    function webhook() {
      const body=JSON.stringify({type:'email.received',data:{email_id:delivery,to:[jobBoardAddress(job,'jobsai',config)],
        from:'HR66 Candidate <'+email+'>',attachments:[{id:attachment,filename:'jobsai-test.pdf'}]}});
      const id='msg_'+randomUUID(),time=String(Math.floor(now/1000));
      const sig=createHmac('sha256',Buffer.from(config.signingSecret.slice(6),'base64'))
        .update(id+'.'+time+'.'+body).digest('base64');
      return new Request('http://localhost/api/job-board-mail/receive',{method:'POST',body,headers:{
        'svix-id':id,'svix-timestamp':time,'svix-signature':'v1,'+sig,
      }});
    }
    const receivingReview=await receiveJobBoardMail(webhook(),{...config,jobsAiDirectSenderVerified:false},()=>assert.fail('JOBSAI cannot be ingested before format acceptance'),now);
    assert.deepEqual(await receivingReview.json(),{status:'review_in_provider'});

    const profile={id:job,title:'HR66 QA',location:'QA'};
    const whatsapp=new URL(jobShare(profile).whatsappUrl);
    assert.equal(whatsapp.searchParams.get('job'),job);
    assert.equal(jobApplicationSource(profile,whatsapp.href),'whatsapp');
    assert.equal(jobApplicationSource({...profile,id:otherJob},whatsapp.href),null);

    await pg.exec('set role anon');
    async function submit(id,token) {
      return (await pg.query("select public.submit_whatsapp_application($1,$2,$3,$4) as id",[id,email.toUpperCase(),pdf.toString('base64'),token])).rows[0].id;
    }
    const application=await submit(job,receipt);
    const impostor=(await pg.query('select public.submit_whatsapp_application($1,$2,$3,$4) as id',
      [job,email,Buffer.from('%PDF-1.4\n% different attachment\n%%EOF').toString('base64'),randomUUID()])).rows[0].id;
    assert.equal(await submit(job,receipt),application);
    await submit(otherJob,randomUUID());
    await pg.exec('reset role');
    await pg.query("insert into storage.objects(bucket_id,name) values ('organization-cvs',$1)",[path]);
    const persist=async data=>{
      assert.equal(data.board,'jobsai');
      assert.equal(data.email,email);
      assert.equal(data.attachments[0].id,attachment);
      return (await pg.query('select public.receive_job_board_mail($1,$2,$3,$4,$5,$6,$7,$8) as status',
        [data.job,data.delivery,data.board,data.email,data.name,path,data.attachments[0].filename,createHash('sha256').update(pdf).digest('hex')])).rows[0].status;
    };
    assert.deepEqual(await (await receiveJobBoardMail(webhook(),config,persist,now)).json(),{status:'received'});
    assert.deepEqual(await (await receiveJobBoardMail(webhook(),config,persist,now)).json(),{status:'replayed'});
    const placements=(await pg.query('select id,job_id,board_sources from public.candidate_placements where job_id=$1',[job])).rows;
    assert.equal(placements.length,1);
    const apps=(await pg.query("select id,source_code,guest_email,jsonb_build_object('id',job_id) as job from public.applications where job_id=$1",[job])).rows;
    assert.equal(apps.length,2);
    await pg.query("update public.candidate_placements set status='interview' where job_id=$1",[job]);
    const documents=(await pg.query('select label,object_path from public.candidate_documents where organization_id=$1',[org])).rows;
    assert.deepEqual(documents,[{label:'jobsai-test.pdf',object_path:path}]);
    await actAs(pg,otherAdmin);
    assert.deepEqual((await pg.query('select * from public.match_job_board_applications($1)',[org])).rows,[]);
    assert.equal((await pg.query('select public.read_guest_application_cv($1) as file',[application])).rows[0].file,null);
    await actAs(pg,admin);
    const matches=(await pg.query('select * from public.match_job_board_applications($1)',[org])).rows;
    assert.deepEqual(matches,[{application_id:application,placement_id:placements[0].id}]);
    const rendered=mergeJobSourceRows(apps,placements,matches);
    assert.deepEqual(rendered.applications.map(row=>row.id),[impostor]);
    assert.equal(rendered.placements.length,1);
    assert.deepEqual(rendered.placements[0].board_sources,['jobsai','whatsapp']);
    assert.deepEqual(rendered.placements[0].guestApplicationIds,[application]);
    assert.equal(rendered.linkedPlacements.get(application),placements[0].id);
    assert.equal((await pg.query('select status from public.candidate_placements where job_id=$1',[job])).rows[0].status,'interview');
    const cv=(await pg.query('select public.read_guest_application_cv($1) as file',[application])).rows[0].file;
    assert.deepEqual(Buffer.from(cv,'base64'),pdf);
    await assert.rejects(pg.query("update public.applications set source_code=null where id=$1",[application]),{code:'42501'});
    // When one record is unavailable to the viewer, keep the accessible application visible.
    assert.deepEqual(mergeJobSourceRows(apps,[],matches).applications,apps);
  } finally {
    await pg.close();
  }
});
