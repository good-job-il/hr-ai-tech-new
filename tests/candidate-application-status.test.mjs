import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applicationReceipt,
  applicationRouteDescription,
  candidateApplicationStage,
} from '../lib/candidate-application-status.mjs';

test('imported applications report platform receipt without claiming employer delivery', () => {
  assert.equal(candidateApplicationStage('submitted', true, 'he'), 'נקלטה ב-hr-ai.tech');
  assert.equal(applicationReceipt(true, 'en'), 'Received by hr-ai.tech');
  assert.match(applicationRouteDescription(true, 'he'), /אין במערכת אישור שהועברה למעסיק/);
  assert.match(applicationRouteDescription(true, 'en'), /no recorded confirmation/i);
});

test('organization applications are visible to its team without claiming they were read', () => {
  assert.equal(candidateApplicationStage('submitted', false, 'en'), 'Available to the recruiting team');
  assert.match(applicationRouteDescription(false, 'he'), /יכול לראות/);
});

test('stage updates do not promise a booked interview and unknown legacy data is explicit', () => {
  assert.equal(candidateApplicationStage('interview', true, 'he'), 'שלב ראיון');
  assert.equal(candidateApplicationStage('withdrawn', false, 'en'), 'Application withdrawn');
  assert.equal(candidateApplicationStage(null, true, 'en'), 'Status unavailable');
  assert.equal(candidateApplicationStage('constructor', true, 'en'), 'Status unavailable');
});
