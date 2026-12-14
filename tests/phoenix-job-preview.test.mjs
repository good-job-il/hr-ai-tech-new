import assert from 'node:assert/strict';
import {test} from 'node:test';
import {previewJobLink} from '../lib/job-link-import.mjs';

const listing='https://www.xnes.co.il/jobs/';
const single=listing+'trading-room-representative-1307';
const record='{name:"trading-room-representative-1307",jobNumber:1307,title:a,subTitle:"Published description",jobDescription:["Duty"],jobRequirements:["Requirement"]}';
const page=content=>'<script>window.__NUXT__=(function(a){return '+content+'})("Published title");</script>';

test('Phoenix preview reads a job bank without executing its JavaScript',async()=>{
  const rows=[record,...Array.from({length:19},(_,i)=>'{name:"job-'+(1400+i)+'",jobNumber:'+(1400+i)+',title:a}'),record];
  const result=await previewJobLink(listing,async url=>({url,html:page('{jobsBank:['+rows.join(',')+']}')}));
  assert.equal(result.records.length,20);
  assert.equal(result.records[0].source_url,single+'/');
  assert.equal(result.records[0].responsibilities,'Duty');
  assert.equal(result.records[0].requirements,'Requirement');
  assert.equal(result.records[0].location,'');
});

test('Phoenix preview selects only the linked job and ignores expressions supplied as text',async()=>{
  const other='{name:"other-2000",jobNumber:2000,title:"Other job"}';
  const read=async url=>({url,html:page('{jobsBank:['+record+','+other+'], selected:'+record+'}')});
  const result=await previewJobLink(single,read);
  assert.equal(result.records.length,1);
  assert.equal(result.records[0].title,'Published title');
  const unsafe=record.replace('title:a','title:process.exit(1)');
  const rejected=await previewJobLink(single,async url=>({url,html:page('{selected:'+unsafe+'}')}));
  assert.equal(rejected.records.length,0);
});
