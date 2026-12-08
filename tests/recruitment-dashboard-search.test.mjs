import {test} from 'node:test';
import {jobCandidateFilters} from '../app/models.ts';
import assert from 'node:assert/strict';
import {candidateSearchFromJob,candidateSearchList} from '../lib/recruitment-context.ts';
import {workspaceNavigationVisible} from '../lib/workspace-navigation.mjs';

test('Dashboard search starts at page one and uses the selected filter in the current pool',()=>{
  const previous={query:'previous',pool:'mine',advanced:{city:'Haifa'},page:3,sort:{key:'name',direction:'desc'},section:'website',advancedOpen:true};
  assert.deepEqual(candidateSearchList({term:' SAP ',scope:'experience_query',openFilters:false},previous),{
    query:'',pool:'all',advanced:{experience_query:'SAP'},page:0,sort:previous.sort,section:'pool',advancedOpen:false,
  });
  assert.deepEqual(candidateSearchList({term:' Acme ',scope:'company',openFilters:true}).advanced,{company:'Acme'});
  assert.equal(candidateSearchList({term:' example@example.invalid ',scope:'query',openFilters:true}).query,'example@example.invalid');
  assert.equal(candidateSearchList({term:' ',scope:'skill',openFilters:true}).advancedOpen,true);
  assert.deepEqual(candidateSearchList({term:' ',scope:'skill',openFilters:true}).advanced,{});
});


test('Job search uses verified locality text and a recognized requirement, without inventing filters',()=>{
  assert.deepEqual(jobCandidateFilters({title:'Data Analyst | Full time',location:'Haifa',experience_years:0,requirements:'Required: SQL'}),{
    job_title:'Data Analyst',city:'Haifa',experience_min:'0',skill:'SQL',
  });
  assert.deepEqual(jobCandidateFilters({title:'אנליסט נתונים',location:'חולון',requirements:'נדרש ניסיון ב-SQL'}),{
    job_title:'אנליסט נתונים',city:'חולון',skill:'SQL',
  });
  for(const [location,work_mode] of [['Haifa / Holon','onsite'],['Haifa','remote'],['לא צוין במקור','onsite']]){
    assert.deepEqual(jobCandidateFilters({title:'Driver',location,work_mode}),{job_title:'Driver'});
  }
});

test('Starting a fresh search does not carry relevance sorting over without a job role',()=>{
  const previous=candidateSearchList({term:'',scope:'query',openFilters:true});
  previous.sort={key:'relevance',direction:'desc'};
  assert.deepEqual(candidateSearchList({term:'SQL',scope:'skill',openFilters:true},previous).sort,{key:'name',direction:'asc'});
});

test('Switching jobs uses the new job filters and role sort from page one',()=>{
  const previous={...candidateSearchList({term:'prior',scope:'company',openFilters:false}),page:4,pageSize:50};
  const advanced=jobCandidateFilters({title:'Data Analyst',location:'Haifa',requirements:'SQL',experience_years:2});
  assert.deepEqual(candidateSearchFromJob(advanced,previous),{
    query:'',pool:'all',advanced:{job_title:'Data Analyst',city:'Haifa',skill:'SQL',experience_min:'2'},
    page:0,sort:{key:'relevance',direction:'desc'},section:'pool',advancedOpen:true,pageSize:50,
  });
});

test('Anonymous visitors and client representatives have no organization candidate route',()=>{
  assert.equal(workspaceNavigationVisible('org-candidates',{signedIn:false,ready:true}),false);
  assert.equal(workspaceNavigationVisible('org-candidates',{signedIn:true,ready:true,client:true}),false);
  assert.equal(workspaceNavigationVisible('org-candidates',{
    signedIn:true,ready:true,org:{id:'test-organization',kind:'employer'},
  }),true);
});
