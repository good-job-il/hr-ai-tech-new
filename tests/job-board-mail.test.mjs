import assert from 'node:assert/strict';
import {createHmac,randomBytes,randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {jobBoardAddress,receiveJobBoardMail} from '../lib/job-board-mail.mjs';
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
    const expected = {board_sources:['AllJobs','דרושים'],status:'interview',full_name:'Maya QA',email:'maya.qa@example.invalid',organization_id:org};
    assert.deepEqual((await read(job)).rows,[expected]);
    assert.deepEqual(await (await send(otherJob,'alljobs',sender,randomUUID())).json(),{status:'received'});
    assert.deepEqual((await read(otherJob)).rows,[{...expected,board_sources:['AllJobs'],status:'submitted',organization_id:otherOrg}]);

    await actAs(pg,otherAdmin);
    assert.deepEqual((await read(job)).rows,[]);
    assert.equal((await pg.query('select public.can_copy_job_board_addresses($1) as allowed',[job])).rows[0].allowed,false);
    await assert.rejects(pg.query("select public.receive_job_board_mail($1,$2,'AllJobs','x@example.invalid','X')",[job,randomUUID()]),{code:'42501'});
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
