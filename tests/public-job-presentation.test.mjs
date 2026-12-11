import {test} from 'node:test';
import assert from 'node:assert/strict';
import {publicJobBody,publicJobLocation,publicMonthlySalary} from '../lib/public-job-presentation.mjs';
import {localizeJob} from '../lib/localized-job.mjs';
import {structureOrganizationJob} from '../lib/organization-job-content.mjs';

test('the public location contains known localities or the published region',()=>{
  const city={id:'c3338db1-96cd-4078-a1ec-2d1a5b1adbe7',location:'לא צוין במקור'};
  assert.equal(publicJobLocation(city,'he'),'קריית גת');
  assert.equal(publicJobLocation(city,'en'),'Qiryat Gat');
  assert.equal(publicJobLocation({location:'אודם 4, פתח תקווה'},'he'),'פתח תקווה');
  assert.equal(publicJobLocation({location:'ת"א והמרכז'},'he'),'תל אביב וגוש דן');
  assert.equal(publicJobLocation({location:'לא צוין בפרסום'},'en'),'');
  assert.equal(publicJobLocation({location:'15 Elm Street, Holon, Israel'},'en'),'Holon');
  assert.equal(publicJobLocation({location:'איירפורט סיטי'},'en'),'Airport City');
  assert.equal(publicJobLocation({location:'Airport City'},'he'),'איירפורט סיטי');
  assert.equal(publicJobLocation({location:'גזית 7, פתח תקווה'},'he'),'פתח תקווה');
  assert.equal(publicJobLocation({location:'מודיעין'},'he'),'מודיעין-מכבים-רעות');
  assert.equal(publicJobLocation({location:'מודיעין עילית'},'he'),'מודיעין עילית');
  assert.equal(publicJobLocation({location:'Modiin'},'en'),"Modi'in-Makkabbim-Re'ut");
  assert.equal(publicJobBody('קריית גת — תמוז 16\nאילת — השרברב 10','he'),'קריית גת\nאילת');
});

test('monthly average and base pay preserve their meaning',()=>{
  const example={description:'שכר: 40 ₪ לשעה + בונוסים בכפוף לעמידה ביעדים; שכר חודשי ממוצע למשרה מלאה כ־8,000 ₪.'};
  assert.deepEqual(publicMonthlySalary(example),{kind:'average',min:8000,max:8000});
  assert.deepEqual(publicMonthlySalary({salary_min:10000,salary_max:12000}),{kind:'stated',min:10000,max:12000});
  assert.deepEqual(publicMonthlySalary({salary_min:8000,salary_max:8000,_original:{benefits:'שכר ממוצע עם שעות נוספות: 11,000–12,000 ₪ ברוטו בחודש'}}),{kind:'averageWithOvertime',min:11000,max:12000});
  assert.deepEqual(publicMonthlySalary({benefits:'Average monthly pay: ILS 10,000–12,000'}),{kind:'average',min:10000,max:12000});
  assert.equal(publicMonthlySalary({description:'שכר ממוצע עם שעות נוספות: 80 ₪ לשעה'}),null);
  assert.equal(publicMonthlySalary({description:'שכר בסיס: 37.87 ₪ לשעה + בונוסים לפי יעדים.'}),null);
  const clean=publicJobBody(example.description,'he');
  assert.doesNotMatch(clean,/40 ₪ לשעה/);
  assert.match(clean,/בונוסים[^;]*; שכר חודשי ממוצע/);
});

test('original content survives public formatting and verified sections are separated',()=>{
  const job={title:'תמיכה 📞',location:'קריית גת',description:'תמיכה בלקוחות.\r\r\nמה עושים ביומיום?\r\nטיפול בתקלות 🛠️\r\nהיקף משרה ומיקום:\r\nמיקום: הצורן 13, קריית גת\r\nתנאים נלווים והטבות:\r\nסיבוס 150 ₪ בחודש'};
  const result=structureOrganizationJob(localizeJob(job,'he'));
  assert.equal(result.description,'תמיכה בלקוחות.');
  assert.equal(result.responsibilities,'טיפול בתקלות');
  assert.match(result.benefits,/מיקום: קריית גת/);
  assert.match(result.benefits,/סיבוס 150 ₪ בחודש/);
  assert.doesNotMatch(result.benefits,/הצורן|📞/);
  assert.match(job.description,/הצורן 13/);
});
