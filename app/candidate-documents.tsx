'use client';
import {useEffect,useRef,useState} from 'react';import dynamic from 'next/dynamic';const CvAutofill=dynamic(()=>import('./cv-autofill'),{ssr:false});import CvDocumentViewer from './cv-document-viewer';import {readCv} from '../lib/cv-client';import {db} from '../lib/supabase';import {cvEmployerNames,cvFileDigest,parseCvText} from '../lib/cv-autofill.mjs';import {useCapabilities} from '../lib/workspace-permissions';
import {findCandidateCv,isCandidateAttachment,namedCandidateCv} from '../lib/candidate-overview-cv.mjs';
import {latestRoleFromExperience} from '../lib/cv-latest-role.mjs';
import {organizationDocumentFormat} from '../lib/organization-document-formats.mjs';
export type CandidateDocument={id:string;object_path:string;label:string;created_at:string};
export function CandidateDocumentView({document,lang}:{document:CandidateDocument;lang:'he'|'en'}){const [open,O]=useState(false);return <div><button onClick={()=>O(!open)}>{open?(lang==='he'?'סגירת צפייה':'Close viewer'):(lang==='he'?'צפייה במסמך':'View document')} · {document.label}</button>{open&&<CvDocumentViewer source={{kind:'organization',document:document.id}} label={document.label} lang={lang}/>}</div>}
export default function CandidateDocuments({org,candidate,identity,userId,lang,onFilled,initiallyOpen=false}:{org:string;candidate:string;identity:{full_name:string;email?:string|null;phone?:string|null};userId:string;lang:'he'|'en';onFilled?:()=>void;initiallyOpen?:boolean}){
 const tr=(a:string,b:string)=>lang==='he'?a:b,cap=useCapabilities(org),context=org+':'+candidate+':'+userId,active=useRef(context);active.current=context;
 const [cvFile,CF]=useState<{file:File;context:string;documentId?:string;fillRole:boolean}|null>(null),[cvCurrent,CC]=useState<Record<string,unknown>>({}),[open,O]=useState(initiallyOpen),[files,F]=useState<CandidateDocument[]>([]),[busy,B]=useState(false),[message,M]=useState('');
 async function load(){const r=await db!.from('candidate_documents').select('id,object_path,label,created_at').eq('candidate_id',candidate).eq('organization_id',org).order('created_at',{ascending:false});if(active.current!==context)return;if(r.error)M(tr('טעינת המסמכים נכשלה','Unable to load documents'));else F(r.data??[])}
 useEffect(()=>{CF(null);CC({});F([]);M('');B(false);if(open)void load()},[context,open]);
 async function downloadDocument(file:CandidateDocument){
  if(busy)return;
  B(true);
  M(tr('מכינים את המסמך להורדה…','Preparing the document for download…'));
  const controller=new AbortController();
  try{
   const source=await readCv({kind:'organization',document:file.id},controller.signal);
   if(active.current!==context)return;
   let output=source;
   let filename=file.label;
   if(!isCandidateAttachment(file.label)){
    const result=source.type==='application/pdf'
     ? await (await import('../lib/cv-pdf')).readCvFields(new File([source],file.label,{type:source.type}),controller.signal,()=>{})
     : await (await import('../lib/organization-document-preview')).organizationDocumentText(source,{omitLegacyBrand:true}).then(text=>({text,fields:parseCvText(text)}));
    if(!namedCandidateCv(file.label)&&!await findCandidateCv([file],identity,async()=>result.fields,controller.signal)){
     if(active.current===context)M(tr('לא זוהו קורות חיים בקובץ. אפשר לצפות בו בכרטיס.','This file could not be identified as a CV. You can view it on the candidate card.'));
     return;
    }
    const [{brandCandidateCv},logo]=await Promise.all([
     import('../lib/candidate-cv-brand.mjs'),
     fetch('/brand-hr-v1.png',{signal:controller.signal}),
    ]);
    if(!logo.ok)throw Error('CV_BRAND_UNAVAILABLE');
    const bytes=brandCandidateCv(result.text.split(/\r?\n/),new Uint8Array(await logo.arrayBuffer()));
    output=new Blob([Uint8Array.from(bytes)],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
    filename=tr('קורות חיים - HR-AI.docx','HR-AI CV.docx');
   }
   if(active.current!==context)return;
   const objectUrl=URL.createObjectURL(output);
   const link=document.createElement('a');
   link.href=objectUrl;
   link.download=filename;
   link.click();
   setTimeout(()=>URL.revokeObjectURL(objectUrl),60000);
   M('');
  }catch{
   if(active.current===context)M(tr('לא ניתן להכין את המסמך להורדה. אפשר לנסות שוב או לצפות בו בכרטיס.','Could not prepare the document for download. Try again or view it on the candidate card.'));
  }finally{if(active.current===context)B(false)}
 }
 async function fillLatestRole(documentId:string,experience:unknown){
  if(active.current!==context)return;
  const role=latestRoleFromExperience(experience);
  if(!role)return;
  const result=await db!.rpc('fill_candidate_latest_role_from_cv',{document:documentId,title:role.title,duties:role.details});
  if(result.error)throw result.error;
  if(result.data&&active.current===context){
   window.dispatchEvent(new CustomEvent('hh-candidate-profile-updated',{detail:{id:candidate}}));
   onFilled?.();
  }
 }
 async function indexCvDocument(documentId:string,label:string,fields:Record<string,string>,fillRole:boolean){
  const names=cvEmployerNames(fields.experience);
  const isCv=names.length>0 && (namedCandidateCv(label) || !!await findCandidateCv([{id:documentId,label}],identity,async()=>fields,new AbortController().signal));
  if(active.current!==context)return;
  const tasks:Promise<unknown>[]=[];
  if(fillRole)tasks.push(fillLatestRole(documentId,fields.experience));
  if(isCv&&cap.can('cv.download'))tasks.push((async()=>{
   const result=await db!.rpc('add_cv_employers',{document:documentId,names});
   if(result.error)throw result.error;
  })());
  const outcomes=await Promise.allSettled(tasks);
  if(outcomes.some(outcome=>outcome.status==='rejected'))throw Error('CV_INDEX_FAILED');
 }
 async function upload(file:File){
  const format=organizationDocumentFormat(file.name);
  if(!format||!file.size||file.size>5242880){M(tr('נדרש PDF, DOCX או TXT עד 5MB','PDF, DOCX or TXT up to 5MB required'));return}
  CF(null);B(true);M('');
  let saved=false;
  try{
   const digest=await cvFileDigest(file);if(active.current!==context)return;
   const object_path=`${org}/${candidate}/${digest}.${format.extension}`;
   const exists=await db!.from('candidate_documents').select('id').eq('organization_id',org).eq('candidate_id',candidate).eq('object_path',object_path).maybeSingle();
   if(exists.error)throw exists.error;
   if(!exists.data){
    const uploaded=await db!.storage.from('organization-cvs').upload(object_path,file,{contentType:format.mime,cacheControl:'0',upsert:false});
    if(uploaded.error&&String((uploaded.error as {statusCode?:string}).statusCode)!=='409')throw uploaded.error;
    const attached=await db!.from('candidate_documents').insert({organization_id:org,candidate_id:candidate,object_path,label:file.name.slice(0,240),uploaded_by:userId});
    if(attached.error&&attached.error.code!=='23505')throw attached.error;
   }
   saved=true;
   if(active.current!==context)return;
   await load();
   const record=await db!.rpc('read_organization_candidate',{candidate});
   if(active.current!==context)return;
   if(record.error||!record.data||record.data.organization_id!==org){M(tr('המסמך נשמר. לא ניתן לטעון פרטים למילוי אוטומטי; בדוק הרשאה ועדכון מערכת.','Document saved. Unable to load autofill details; check access and system update.'));return}
   const document=exists.data??(await db!.from('candidate_documents').select('id').eq('organization_id',org).eq('candidate_id',candidate).eq('object_path',object_path).single()).data;
   const fillRole=Boolean(document)&&!record.data.latest_role_title?.trim()&&!record.data.latest_role_details?.trim();
   const typedFile=file.type===format.mime?file:new File([file],file.name,{type:format.mime});
   if(format.extension!=='pdf'){
    if(document&&!isCandidateAttachment(file.name)){
     const text=await (await import('../lib/organization-document-preview')).organizationDocumentText(typedFile);
     await indexCvDocument(document.id,file.name,parseCvText(text),fillRole);
    }
    if(active.current===context)M(tr('המסמך נשמר.','Document saved.'));
    return;
   }
   CC(record.data);
   CF({file:typedFile,context,documentId:document?.id,fillRole});
   M(tr('המסמך נשמר. קורא פרטים למילוי השדות הריקים.','Document saved. Reading details to fill empty fields.'));
  }catch{if(active.current===context)M(saved
   ? tr('המסמך נשמר. חלק מפרטי הניסיון לא נוספו לחיפוש.','Document saved. Some work history could not be added to search.')
   : tr('לא ניתן להשלים את העלאת המסמך ושיוכו.','Unable to complete the upload and attachment.'))}
  finally{if(active.current===context)B(false)}
 }
 return <div className="candidateDocuments"><button type="button" aria-expanded={open} onClick={()=>O(!open)}>{tr('קורות חיים ומסמכים','CV and documents')}</button>{open&&<>
  <p className="muted">{tr('המסמכים פרטיים לארגון ונגישים לפי הרשאות המועמד.','Documents are private to the organization and follow candidate access permissions.')}</p>
  {files.map(file=><article key={file.id}>
   <CandidateDocumentView document={file} lang={lang}/>
   <small>{new Date(file.created_at).toLocaleDateString(lang)}</small>
   {cap.can('cv.download')&&<button type="button" disabled={busy} onClick={()=>void downloadDocument(file)}>
    {isCandidateAttachment(file.label)?tr('הורדת מסמך','Download document')
     :namedCandidateCv(file.label)?tr('הורדת קורות חיים','Download CV')
     :tr('בדיקה והורדה','Check and download')}
   </button>}
  </article>)}
  {!files.length&&<p>{tr('טרם נוספו מסמכים','No documents added yet')}</p>}
  {cap.can('candidates.write')&&<label>{tr('העלאת PDF, DOCX או TXT עד 5MB','Upload PDF, DOCX or TXT up to 5MB')}<input type="file" accept=".pdf,.docx,.txt" disabled={busy} onChange={e=>{const input=e.currentTarget,file=input.files?.[0];input.value='';if(file)void upload(file)}}/></label>}
  {cvFile?.context===context&&<CvAutofill key={context} file={cvFile.file} current={cvCurrent} scope="organization" lang={lang} onClose={()=>CF(null)} onRead={fields=>{
   const documentId=cvFile.documentId;
   if(documentId&&!isCandidateAttachment(cvFile.file.name))void indexCvDocument(documentId,cvFile.file.name,fields,cvFile.fillRole).catch(()=>{
    if(active.current===context)M(tr('המסמך נשמר. חלק מפרטי הניסיון לא נוספו לחיפוש.','Document saved. Some work history could not be added to search.'));
   });
  }} onApply={async details=>{
   if(active.current!==context)throw Error('CV_CONTEXT_CHANGED');
   const r=await db!.rpc('fill_candidate_from_cv',{candidate,details});if(r.error)throw r.error;
   const record=await db!.rpc('read_organization_candidate',{candidate});if(record.error||!record.data||record.data.organization_id!==org)throw Error('CANDIDATE_UNAVAILABLE');
   if(active.current!==context)throw Error('CV_CONTEXT_CHANGED');CC(record.data);window.dispatchEvent(new CustomEvent('hh-candidate-profile-updated',{detail:{id:candidate}}));onFilled?.();return r.data?.filled??[];
  }}/>}
  {message&&<p role="status">{message}</p>}
 </>}</div>;
}
