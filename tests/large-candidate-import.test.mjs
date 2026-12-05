import {test} from 'node:test';import assert from 'node:assert/strict';import {parseDelimitedTable,suggestCandidateMapping,mapCandidateRows,largeImportRowError,safeImportCsvCell} from '../lib/large-candidate-import.mjs';
test('Candidate-name headers are recognized in English templates and Civi profile exports',()=>{
 for(const name of ['Full name','שם המועמד']) {
  assert.deepEqual(suggestCandidateMapping([name,'Email']),{0:'full_name',1:'email'});
 }
});
test('employment history maps independently from desired roles',()=>{
 const headers=['מעסיק נוכחי','מעסיקים קודמים','ניסיון תעסוקתי','תפקיד קודם','סוג משרה'];
 const mapping=suggestCandidateMapping(headers);
 assert.deepEqual(mapCandidateRows([['Current','Previous','Used a forklift','Operator','Warehouse supervisor']],mapping),[{
  current_company:'Current',previous_companies:'Previous',experience:'Used a forklift',previous_roles:'Operator',roles:'Warehouse supervisor'
 }]);
});
test('52,000-row Hebrew source maps roles, preserves phones and preserves requested source fields and ignores status and original recruiter',()=>{
 const header=['עדכון אחרון','שם מלא','סוג משרה','סטטוס','תאריך עדכון','טלפון 1','עיר מגורים','מין','גיל','שנת לידה','מצב משפחתי','ניידות','רשיון נהיגה','רכז'];
 const text=[header.join('\t'),...Array.from({length:52000},(_,i)=>['01/10/2026',`מועמד בדיקה ${i}`,'הנהלת חשבונות','ישן','02/10/2026','0508234567','חיפה','מידע שלא מיובא','40','1986','','','','רכז קודם'].join('\t'))].join('\n');
 const table=parseDelimitedTable(text);assert.equal(table.rows.length,52000);const mapping=suggestCandidateMapping(table.headers);assert.equal(mapping[2],'roles');assert.equal(mapping[5],'phone');assert.equal(mapping[0],'source_last_updated_at');assert.equal(mapping[4],'');
 const mapped=mapCandidateRows(table.rows,mapping);assert.equal(mapped.length,52000);assert.equal(mapped[0].gender,'מידע שלא מיובא');assert.equal(mapped[0].reported_age,'40');assert.equal(mapped[0].birth_year,'1986');assert.equal(mapped[0].source_last_updated_at,'2026-10-01');assert.ok(!Object.values(mapping).includes('status'));assert.equal(mapping[13],'');assert.equal(mapped[51999].phone,'0508234567');assert.equal(largeImportRowError(mapped[0]),null);
});
test('CSV quoted multiline values and date mapping remain explicit',()=>{const t=parseDelimitedTable('\uFEFFשם מלא,טלפון 1,סוג משרה,עדכון אחרון\r\n"שם, לדוגמה",0508234567,"חשב;\nכלכלן",31/10/2026');assert.equal(t.rows.length,1);const m=suggestCandidateMapping(t.headers);m[3]='source_updated_at';const row=mapCandidateRows(t.rows,m)[0];assert.equal(row.full_name,'שם, לדוגמה');assert.equal(row.source_updated_at,'2026-10-31');assert.equal(largeImportRowError({full_name:'בדיקה'}),'CONTACT_REQUIRED');assert.equal(largeImportRowError({full_name:'בדיקה',phone:'508234567'}),null);assert.equal(safeImportCsvCell('=HYPERLINK("bad")'),'"\'=HYPERLINK(""bad"")"');assert.throws(()=>parseDelimitedTable('name\n"unclosed'),/INVALID_CSV/)});

test('Requested demographic fields remain exact optional source values, never inferred',()=>{const m=suggestCandidateMapping(['שם מלא','טלפון 1','אזור מגורים','מין','גיל','שנת לידה','מצב משפחתי','ניידות','רשיון נהיגה','עדכון אחרון']);const r=mapCandidateRows([['בדיקה','0508234567','השרון','אישה','40','1986','נשואה','רכב פרטי','B','31/10/2026']],m)[0];assert.equal(r.region,'השרון');assert.equal(r.mobility,'רכב פרטי');assert.equal(r.driving_license,'B');assert.equal(r.marital_status,'נשואה');assert.equal(largeImportRowError(r),null);assert.equal(largeImportRowError({...r,reported_age:'999'}),'INVALID_AGE_OR_YEAR');assert.equal(largeImportRowError({...r,source_last_updated_at:'2026-02-31'}),'INVALID_DATE');assert.equal(mapCandidateRows([['בדיקה','0508234567','','','','1986']],m)[0].reported_age,'')});

test('Day-first source timestamps, missing age placeholders and raw evidence are preserved',()=>{const row=mapCandidateRows([['Test','508234567','04/12/2023 09:05','-','']],{0:'full_name',1:'phone',2:'source_last_updated_at',3:'reported_age',4:'birth_year'})[0];assert.equal(row.source_last_updated_at,'2023-12-04');assert.equal(row.source_raw_values.source_last_updated_at,'04/12/2023 09:05');assert.equal(row.reported_age,'');assert.equal(largeImportRowError(row),null);assert.equal(largeImportRowError({...row,source_last_updated_at:'31/02/2023 09:05'}),'INVALID_DATE');assert.equal(largeImportRowError({...row,source_last_updated_at:'04/12/2023 29:05'}),'INVALID_DATE')});
