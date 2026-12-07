import {test} from 'node:test';
import assert from 'node:assert/strict';
import {candidateSearchList} from '../lib/recruitment-context.ts';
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

test('Anonymous visitors and client representatives have no organization candidate route',()=>{
  assert.equal(workspaceNavigationVisible('org-candidates',{signedIn:false,ready:true}),false);
  assert.equal(workspaceNavigationVisible('org-candidates',{signedIn:true,ready:true,client:true}),false);
  assert.equal(workspaceNavigationVisible('org-candidates',{
    signedIn:true,ready:true,org:{id:'test-organization',kind:'employer'},
  }),true);
});
