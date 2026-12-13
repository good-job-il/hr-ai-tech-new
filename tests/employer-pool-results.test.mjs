import assert from 'node:assert/strict';
import test from 'node:test';
import {employerPoolResultFilters,sourcePeriodStart,savedEmployerPoolFilters,resolveSavedPoolFilters,validPoolBaseline,previousEmployerKeyword} from '../lib/employer-pool-results.mjs';

test('server filters use source dates in the local calendar and the selected page size', ()=>{
  const now=new Date('2026-12-09T22:30:00Z');
  assert.equal(sourcePeriodStart(7,now),'2026-12-04');
  assert.deepEqual(employerPoolResultFilters({period:30,size:50,sort:'recent'},'',now),{
    source_updated_since:'2026-11-11',sort_by:'source_updated_at',sort_direction:'desc',page_size:'50',
  });
  assert.equal(employerPoolResultFilters({sort:'relevance'},'Driver').sort_by,'relevance');
  assert.equal(employerPoolResultFilters({},'').sort_by,'created_at');
});

test('invalid controls and relevance without a role are rejected', ()=>{
  assert.equal(employerPoolResultFilters({size:100},'Driver'),null);
  assert.equal(employerPoolResultFilters({period:'7'},'Driver'),null);
  assert.equal(employerPoolResultFilters({sort:'name'},'Driver'),null);
  assert.equal(employerPoolResultFilters({sort:'relevance'},''),null);
});

test('saved searches retain the size and ordering and recalculate the rolling period', ()=>{
  const saved=savedEmployerPoolFilters({company:'',city:'Tamra',jobTitle:'Driver'},{period:7,size:50,sort:'relevance'});
  assert.equal(saved.employer_pool_search,'true');
  assert.equal(saved.page_size,'50');
  assert.equal(saved.sort_by,'relevance');
  assert.equal(saved.city,'Tamra');
  assert.equal(saved.source_updated_since,undefined);
  const first=resolveSavedPoolFilters(saved,new Date('2026-12-09T22:30:00Z'));
  const second=resolveSavedPoolFilters(saved,new Date('2026-12-10T22:30:00Z'));
  assert.equal(first.source_updated_since,'2026-12-04');
  assert.equal(second.source_updated_since,'2026-12-05');
  assert.deepEqual(resolveSavedPoolFilters({city:'Tamra',source_updated_since:'2024-03-10'}),{city:'Tamra',source_updated_since:'2024-03-10'});
});

test('new-only cutoff accepts authenticated database timestamps and rejects other strings', ()=>{
  assert.equal(validPoolBaseline('2026-12-09T12:20:10.123456+00:00'),true);
  assert.equal(validPoolBaseline('2026-12-09T12:20:10.123Z'),true);
  assert.equal(validPoolBaseline('2026-12-09'),false);
  assert.equal(validPoolBaseline('9999-99-99T99:00:00Z'),false);
});

test('Free text accepts partial and non-catalogued employer names without SQL wildcards',()=>{
  assert.equal(previousEmployerKeyword('  קוראל   סמארט '),'קוראל סמארט');
  assert.equal(previousEmployerKeyword('NORTH Logistics'),'NORTH Logistics');
  for (const input of ['%','a','123','North%','North_','North\\West',null]) assert.equal(previousEmployerKeyword(input),'');
});
