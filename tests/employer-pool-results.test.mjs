import assert from 'node:assert/strict';
import test from 'node:test';
import {employerPoolResultFilters,sourcePeriodStart} from '../lib/employer-pool-results.mjs';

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
