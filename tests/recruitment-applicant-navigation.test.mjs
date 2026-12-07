import test from 'node:test';
import assert from 'node:assert/strict';
import {rankNewApplications} from '../lib/candidate-job-search.mjs';
import {applicantKey,nextApplicant} from '../lib/recruitment-applicant-navigation.mjs';

const row=(id,status='submitted',manual=false)=>({id,status,manual,created_at:'2026-12-07T09:00:00Z'});

test('next applicant uses the visible stage filter and the existing skill order',()=>{
  const needsReview=row('review','reviewing');
  const strong=row('strong'),medium=row('medium'),noScore=row('no-score');
  const rows=rankNewApplications([needsReview,noScore,medium,strong].filter(item=>item.status==='submitted'),{strong:90,medium:45});
  assert.equal(nextApplicant(rows,applicantKey(strong),new Set())?.id,'medium');
  assert.equal(nextApplicant(rows,applicantKey(medium),new Set())?.id,'no-score');
  assert.equal(nextApplicant(rows,applicantKey(noScore),new Set()),undefined);
  assert.equal(nextApplicant(rows,applicantKey(needsReview),new Set()),undefined);
});

test('a stage change continues the same pass and only opens still-visible records',()=>{
  const strong=row('strong','reviewing'),first=row('first'),manual=row('first','submitted',true),later=row('later');
  const remainder=[applicantKey(first),applicantKey(manual),applicantKey(later)];
  assert.equal(nextApplicant([first,later,strong],applicantKey(strong),new Set([applicantKey(first)]),remainder),later);
  assert.equal(nextApplicant([manual,later],applicantKey(strong),new Set([applicantKey(first)]),remainder),manual);
  assert.equal(nextApplicant([strong],applicantKey(strong),new Set(),remainder),undefined);
});
