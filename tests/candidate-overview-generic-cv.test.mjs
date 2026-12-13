import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {findCandidateCv} from '../lib/candidate-overview-cv.mjs';
import {cvTextFromItems,parseCvText} from '../lib/cv-autofill.mjs';

test('a generic PDF is opened only when its contents identify the candidate and contain CV sections',async()=>{
  const documents=[
    {id:'license',label:'רישיון נהיגה.pdf'},
    {id:'generic-license',label:'scan-1.pdf'},
    {id:'other-cv',label:'scan-2.pdf'},
    {id:'generic-cv',label:'scan-3.pdf'},
  ];
  const signal=new AbortController().signal;
  const pdf=await import('pdfjs-dist/legacy/build/pdf.mjs');
  const bytes=await readFile(new URL('./fixtures/cv-autofill/he-text.pdf',import.meta.url));
  const file=pdf.getDocument({data:new Uint8Array(bytes),verbosity:0});
  const reads=[];
  try{
    const fields=async id=>{
      reads.push(id);
      if(id==='generic-license')return parseCvText('שם מלא: מאיה לוי\nרישיון נהיגה C1');
      if(id==='other-cv')return parseCvText('שם מלא: מישהי אחרת\nניסיון תעסוקתי\nנהיגה\nכישורים\nניהול מסלול');
      assert.equal(id,'generic-cv');
      const page=await (await file.promise).getPage(1);
      return parseCvText(cvTextFromItems((await page.getTextContent()).items));
    };
    const match=await findCandidateCv(documents,{full_name:'מאיה לוי',email:'maya@example.invalid'},fields,signal);
    assert.equal(match?.id,'generic-cv');
    assert.deepEqual(reads,['generic-license','other-cv','generic-cv']);
    assert.equal(await findCandidateCv(documents.slice(0,3),{full_name:'מאיה לוי'},fields,signal),null);
    const abort=new AbortController();
    const aborted=await findCandidateCv(documents,{full_name:'מאיה לוי'},async()=>{
      abort.abort();
      return {full_name:'מאיה לוי',experience:'QA work',skills:'QA skills'};
    },abort.signal);
    assert.equal(aborted,null);
  }finally{await file.destroy();}
});
