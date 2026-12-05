import {test} from 'node:test';
import assert from 'node:assert/strict';
import {organizationJobField,structureOrganizationJob} from '../lib/organization-job-content.mjs';

test('legacy organization job sections are shown separately and existing fields are preserved',()=>{
  const original={
    title:'מנהלת חשבונות',
    description:'הצטרפו לצוות הכספים.\r\n\r\nתחומי אחריות:\r\n• קליטת חשבוניות.\r\nדרישות: ניסיון של שנתיים.\r\nתנאים והטבות:\r\nמשרה מלאה.',
    requirements:'ניסיון של שנתיים.',
    responsibilities:'התאמות ספקים.',
  };
  const display=structureOrganizationJob(original);
  assert.equal(display.description,'הצטרפו לצוות הכספים.');
  assert.equal(display.responsibilities,'התאמות ספקים.\n\n• קליטת חשבוניות.');
  assert.equal(display.requirements,'ניסיון של שנתיים.');
  assert.equal(display.benefits,'משרה מלאה.');
  assert.match(original.description,/תחומי אחריות/);
  assert.deepEqual(structureOrganizationJob(display),display);
});

test('headings in prose and jobs with no source sections are left intact',()=>{
  const plain={title:'Analyst',description:'Explain what meets the requirements: discuss this with the team.'};
  assert.equal(structureOrganizationJob(plain),plain);
  const job=structureOrganizationJob({title:'Analyst',description:'Requirements: SQL\nWorking conditions: Hybrid'});
  assert.equal(job.description,'Analyst');
  assert.equal(job.requirements,'SQL');
  assert.equal(job.benefits,'Hybrid');
});

test('a saved domain wins and recognized taxonomy labels follow the selected language',()=>{
  assert.equal(organizationJobField({title:'Role',category:'finance'},'en'),'Finance & Accounting');
  assert.equal(organizationJobField({title:'Unknown Role 90210'},'he'),'');
  assert.equal(organizationJobField({title:'Software Engineer'},'en'),'Software & Technology');
});
