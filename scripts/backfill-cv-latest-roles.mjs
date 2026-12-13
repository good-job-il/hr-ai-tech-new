import {createClient} from '@supabase/supabase-js';
import {load} from 'cheerio';
import {unzipSync} from 'fflate';
import {createRequire} from 'node:module';
import {dirname,resolve} from 'node:path';
import {access} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {cvEmployerNames,cvTextFromItems,parseCvText} from '../lib/cv-autofill.mjs';
import {findCandidateCv,isCandidateAttachment,namedCandidateCv} from '../lib/candidate-overview-cv.mjs';
import {isOriginalResumeLabel,latestRoleFromExperience} from '../lib/cv-latest-role.mjs';
import {organizationAnonymousProfile} from '../lib/organization-anonymous-profile.mjs';
import {organizationDocumentFormat} from '../lib/organization-document-formats.mjs';

const {values}=parseArgs({options:{
  organization:{type:'string'},limit:{type:'string'},after:{type:'string'},apply:{type:'boolean'},employers:{type:'boolean'},
}});
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu;
const limit=Number(values.limit);
if (!uuid.test(values.organization??'') || !Number.isInteger(limit) || limit<1 || limit>100 ||
    (values.after!==undefined && !uuid.test(values.after))) {
  throw new Error('Specify --organization UUID --limit 1..100 [--after UUID] [--apply]');
}
const client=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SECRET_KEY,{
  auth:{persistSession:false,autoRefreshToken:false},
});
const maximumSize=5_242_880;
class SkippedDocument extends Error {}
const decoder=new TextDecoder('utf-8',{fatal:true});

function readResult(result,operation) {
  if(result.error)throw new Error(operation+' failed: '+(result.error.code??'storage error'));
  return result.data;
}

async function documentText(blob,extension) {
  if (!blob.size || blob.size>maximumSize) throw new SkippedDocument('Document size');
  const bytes=new Uint8Array(await blob.arrayBuffer());
  if(extension==='txt'){
    const encoding=bytes[0]===0xff&&bytes[1]===0xfe?'utf-16le':
      bytes[0]===0xfe&&bytes[1]===0xff?'utf-16be':'utf-8';
    return new TextDecoder(encoding,{fatal:true}).decode(bytes);
  }
  if(extension==='docx'){
    const xml=unzipSync(bytes,{filter:entry=>entry.name==='word/document.xml'&&entry.originalSize<=maximumSize})['word/document.xml'];
    if(!xml)throw new SkippedDocument('Missing document XML');
    const source=decoder.decode(xml);
    if(/<!DOCTYPE/iu.test(source))throw new SkippedDocument('Document XML DTD');
    const $=load(source,{xml:true});
    return $('*').filter((_,element)=>element.name?.split(':').at(-1)==='p').map((_,paragraph)=>
      $(paragraph).find('*').map((_,element)=>{
        const tag=element.name?.split(':').at(-1);
        if(tag==='t')return $(element).text();
        if(tag==='br'||tag==='cr')return '\n';
        if(tag==='tab')return '\t';
        return '';
      }).get().join('')
    ).get().join('\n');
  }
  const require=createRequire(import.meta.url);
  const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
  let worker;
  const loading=getDocument({
    data:bytes,enableXfa:false,useSystemFonts:false,
    standardFontDataUrl:resolve(dirname(require.resolve('pdfjs-dist/package.json')),'standard_fonts')+'/',
  });
  try {
    const pdf=await loading.promise;
    if(pdf.numPages>30)throw new SkippedDocument('Page limit');
    let text='';
    for(let index=1;index<=pdf.numPages;index++){
      const page=await pdf.getPage(index);
      let pageText=cvTextFromItems((await page.getTextContent()).items);
      if((pageText.match(/\p{L}/gu)??[]).length<40){
        if(!worker){
          const langPath=fileURLToPath(new URL('../public/ocr/v7/lang/',import.meta.url));
          try{await access(resolve(langPath,'heb.traineddata.gz'));await access(resolve(langPath,'eng.traineddata.gz'))}
          catch{throw new SkippedDocument('Local OCR models missing')}
          const {createWorker,OEM}=await import('tesseract.js');
          worker=await createWorker(['heb','eng'],OEM.LSTM_ONLY,{langPath,cacheMethod:'none'});
        }
        const {createCanvas}=require('@napi-rs/canvas');
        const base=page.getViewport({scale:1});
        const viewport=page.getViewport({scale:Math.min(2.5,Math.sqrt(2500000/(base.width*base.height)))});
        const canvas=createCanvas(Math.ceil(viewport.width),Math.ceil(viewport.height));
        await page.render({canvas,viewport}).promise;
        const {data}=await worker.recognize(canvas.toBuffer('image/png'));
        if(data.confidence<65)throw new SkippedDocument('Low-confidence OCR');
        pageText=data.text;
      }
      page.cleanup();
      text+=pageText+'\n';
      if(text.length>200000)throw new SkippedDocument('Text limit');
    }
    return text;
  } finally {
    await worker?.terminate().catch(()=>{});
    await loading.destroy();
  }
}

function employerKey(name){return name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'')}
const arrayLiteral = names => '{'+names.map(name=>JSON.stringify(name)).join(',')+'}';

async function indexEmployers(card,report){
  const manual=[card.current_company,card.previous_companies].flatMap(value=>(value??'').split(/[\n\r,;|()]+/u));
  const known=new Set([...(card.cv_employers??[]),...manual].map(employerKey));
  const proposed=[];
  for(const doc of card.candidate_documents){
    report.documents++;
    const format=organizationDocumentFormat(doc.object_path);
    if(!format||isCandidateAttachment(doc.label)){report.otherDocument++;continue}
    try {
      const file=readResult(await client.storage.from('organization-cvs').download(doc.object_path),'Document read');
      const fields=parseCvText(await documentText(file,format.extension));
      if(!namedCandidateCv(doc.label)&&!isOriginalResumeLabel(doc.label)&&!await findCandidateCv([doc],card,async()=>fields,new AbortController().signal)){
        report.ambiguousFile++;continue;
      }
      const names=cvEmployerNames(fields.experience);
      if(!names.length){report.noExplicitEmployer++;continue}
      report.recognizedDocuments++;
      for(const name of names){
        const key=employerKey(name);
        if(known.has(key)||(card.cv_employers?.length??0)+proposed.length>=100)continue;
        known.add(key);
        proposed.push(name);
      }
    }catch(error){
      report.unreadable++;
      const reason=error instanceof SkippedDocument?error.message:'Document unavailable or invalid';
      report.skippedFiles[reason]=(report.skippedFiles[reason]??0)+1;
    }
  }
  if(!proposed.length)return;
  report.proposals++;report.newNames+=proposed.length;
  if(!values.apply)return;
  const existing=card.cv_employers??[];
  let update=client.from('candidates').update({cv_employers:[...existing,...proposed]})
    .eq('organization_id',values.organization).eq('id',card.id).is('merged_into',null)
    .eq('cv_employers',arrayLiteral(existing));
  for(const key of ['current_company','previous_companies'])update=card[key]===null?update.is(key,null):update.eq(key,card[key]);
  const changed=readResult(await update.select('id'),'Employer index update');
  if(changed.length)report.written++;
  else report.changedConcurrently++;
}

const columns=values.employers?'id,full_name,email,phone,current_company,previous_companies,cv_employers':'id,latest_role_title,latest_role_details';
let query=client.from('candidates')
  .select(columns+',candidate_documents!inner(id,label,object_path,organization_id)')
  .eq('organization_id',values.organization).eq('candidate_documents.organization_id',values.organization)
  .is('merged_into',null).order('id').limit(limit);
if(values.after)query=query.gt('id',values.after);
const cards=readResult(await query,'Document metadata lookup');
const report={mode:values.apply?'apply':'preview',sample:cards.length,ambiguousFile:0,unreadable:0,
  proposals:0,written:0,changedConcurrently:0,skippedFiles:{},...(values.employers
    ? {documents:0,recognizedDocuments:0,otherDocument:0,noExplicitEmployer:0,newNames:0}
    : {existing:0,unclearRole:0,expandable:0})};
for(const card of cards){
  if(values.employers){await indexEmployers(card,report);continue}
  if(card.latest_role_title.trim()||card.latest_role_details.trim()){report.existing++;continue}
  const resumes=card.candidate_documents.filter(doc=>isOriginalResumeLabel(doc.label)&&organizationDocumentFormat(doc.object_path));
  const originals=resumes.filter(doc=>/\b(?:original|source)\b|מקורי/iu.test(doc.label));
  const selected=originals.length?originals:resumes;
  if(selected.length!==1){report.ambiguousFile++;continue}
  const document=selected[0];
  let role;
  try{
    const file=readResult(await client.storage.from('organization-cvs').download(document.object_path),'Document read');
    const text=await documentText(file,organizationDocumentFormat(document.object_path).extension);
    role=latestRoleFromExperience(parseCvText(text).experience);
  }catch(error){
    report.unreadable++;
    const reason=error instanceof SkippedDocument?error.message:'Document unavailable or invalid';
    report.skippedFiles[reason]=(report.skippedFiles[reason]??0)+1;
    continue;
  }
  if(!role){report.unclearRole++;continue}
  report.proposals++;
  const profile=organizationAnonymousProfile({latest_role_title:role.title,latest_role_details:role.details});
  if(profile.latest_role&&(profile.latest_role.experience_codes.length||profile.latest_role.workplace_codes.length))report.expandable++;
  if(values.apply){
    const changed=readResult(await client.rpc('fill_candidate_latest_role_from_cv',{
      document:document.id,title:role.title,duties:role.details,
    }),'Fill role');
    if(changed)report.written++;
    else report.changedConcurrently++;
  }
}
console.log(JSON.stringify({...report,after:cards.length===limit?cards.at(-1).id:null}));
