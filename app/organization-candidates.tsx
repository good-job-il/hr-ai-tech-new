'use client';
import CandidateNextAction from './candidate-next-action';
import CandidateWorkHistory,{type WorkHistoryEntry} from './candidate-work-history';
import {candidateExperienceMatch} from '../lib/candidate-experience-match.mjs';
import {candidatePoolScope} from '../lib/candidate-pool-scope.mjs';
import CandidateActivity,{CandidateHistoryIdentity} from './candidate-activity';
import CandidateJobAssignment from './candidate-job-assignment';
import type {HiringTarget,RecruitmentListMemory} from '../lib/recruitment-context';
import type {OrganizationJob} from './models';
import {useListScroll} from '../lib/use-list-scroll';
import {requestCandidatePool} from '../lib/candidate-pool-request.mjs';
import CandidateCorrespondence from './candidate-correspondence';import dynamic from 'next/dynamic';import {useEffect,useRef,useState} from 'react';import {db} from '../lib/supabase';import {useCapabilities} from '../lib/workspace-permissions';import CandidateEditor from './candidate-editor';import CandidateColumnSettings,{candidateColumns,defaultCandidateColumns,type CandidateColumn} from './candidate-column-settings';import CandidateSavedFilters from './candidate-saved-filters';import CandidateProfessional from './candidate-professional';import CandidateDocuments from './candidate-documents';import {CandidateTransfer,CandidateExport} from './candidate-actions';import CandidateDuplicates from './candidate-duplicates';import CandidateMerge from './candidate-merge';import UiIcon from './ui-icon';
const BulkImport=dynamic(()=>import('./bulk-candidate-import'));const LargeCandidateImport=dynamic(()=>import('./large-candidate-import'));
type Candidate={id:string;owner_id:string;full_name:string;email:string;phone?:string;visibility:string;created_at:string;updated_at?:string;experience?:string;matched_work?:WorkHistoryEntry};
export default function OrganizationCandidates({org,userId,lang,onPipeline,onReturnToJob,jobs=[],memory}:{org:{id:string;kind:string};userId:string;lang:'he'|'en';onPipeline:(target?:HiringTarget)=>void;onReturnToJob?:()=>void;jobs?:OrganizationJob[];memory?:RecruitmentListMemory}){
 const stored=memory?.candidates;
 const localScroll=useRef({page:0,box:0});
 const he=lang==='he',t=(a:string,b:string)=>he?a:b,cap=useCapabilities(org.id);const [sort,SORT]=useState<{key:CandidateColumn;direction:'asc'|'desc'}>(stored?.sort??{key:'name',direction:'asc'}),[columns,COLS]=useState<CandidateColumn[]>(defaultCandidateColumns),[rows,R]=useState<Candidate[]>([]),[count,C]=useState<number|null>(null),[query,Q]=useState(stored?.query??''),[search,S]=useState(stored?.query??''),[pool,P]=useState(stored?.pool??'all'),[advanced,ADV]=useState<Record<string,string>>(stored?.advanced??{}),[page,G]=useState(stored?.page??0),[selected,X]=useState<Candidate|null>(null),[panel,F]=useState(''),[tab,T]=useState('details'),[section,V]=useState(stored?.section??'pool'),[advancedOpen,setAdvancedOpen]=useState(stored?.advancedOpen??false),[error,E]=useState(''),[busy,B]=useState(false),[loading,L]=useState(false),[members,M]=useState<{user_id:string;display_name:string}[]>([]),[pair,PAIR]=useState<{source:string;target:string}>(),[mergeRows,MR]=useState<Candidate[]>([]);const sequence=useRef(0),activeRequest=useRef<AbortController|null>(null);const [requestInfo,RI]=useState<{ms:number;status:number;code?:string}>({ms:0,status:0});
 useEffect(()=>{if(query===search)return;const timer=setTimeout(()=>{S(query);G(0)},250);return()=>clearTimeout(timer)},[query,search]);
 useEffect(()=>{if(memory)memory.candidates={query,pool,advanced,page,sort,section,advancedOpen}},[memory,query,pool,advanced,page,sort,section,advancedOpen]);
 async function load(){const version=++sequence.current;activeRequest.current?.abort();const controller=new AbortController();activeRequest.current=controller;const started=performance.now();L(true);E('');const r=await requestCandidatePool(db!,{org:org.id,filters:{...advanced,query:search,pool:candidatePoolScope(org.kind,pool),sort_by:sort.key,sort_direction:sort.direction,ui_lang:lang},page},controller.signal);if(version!==sequence.current||controller.signal.aborted)return;RI({ms:Math.round(performance.now()-started),status:r.status,code:r.error?.code});L(false);if(r.error)E(t('טעינת המאגר נכשלה.','Unable to load candidate pool.'));else{R(r.data.rows??[]);C(r.data.count);if(selected){const fresh=(r.data.rows as Candidate[])?.find(c=>c.id===selected.id);if(fresh)X(fresh)}}}
 useEffect(()=>{void load();return()=>{sequence.current++;activeRequest.current?.abort()}},[org.id,userId,page,pool,search,JSON.stringify(advanced),sort.key,sort.direction,lang]);useEffect(()=>{if(cap.can('team.configure'))void db!.rpc('team_directory',{org:org.id}).then(r=>M(r.error?[]:r.data??[]))},[org.id,cap.list.join(',')]);useEffect(()=>{const close=(e:KeyboardEvent)=>{if(e.key==='Escape'){F('');X(null)}};document.addEventListener('keydown',close);return()=>document.removeEventListener('keydown',close)},[]);
 const experienceMatches = new Map(rows.map(candidate => [
   candidate.id, candidateExperienceMatch(candidate.matched_work?.duties??candidate.experience,
     candidate.matched_work?advanced.work_duties:advanced.experience_text)
     || candidateExperienceMatch(candidate.experience,advanced.experience_text),
 ]));
 const searchJob=jobs.find(job=>job.id===memory?.candidateSearchJobId&&job.organization_id===org.id);
 const [placements,setPlacements]=useState<Record<string,{id:string;status:string;created_at:string}>>({});
 const [activityVersion,setActivityVersion]=useState(0);
 const [shortlist,setShortlist]=useState<Record<string,{review_requested:boolean;review_note:string}>>({});
 const [shortlistBusy,setShortlistBusy]=useState('');
 const [shortlistError,setShortlistError]=useState('');
 const [bulkSelection,setBulkSelection]=useState<Set<string>>(new Set());
 const [bulkBusy,setBulkBusy]=useState(false);
 const [bulkMessage,setBulkMessage]=useState('');
 const bulkPending=useRef(false);
 useEffect(()=>{setBulkSelection(new Set());setBulkMessage('');},[rows,searchJob?.id]);
 async function assignSelection(){
   if(bulkPending.current||!searchJob||searchJob.status!=='open'||!bulkSelection.size)return;
   bulkPending.current=true;setBulkBusy(true);setBulkMessage('');
   try{
     const input=rows.filter(row=>bulkSelection.has(row.id)&&!placements[row.id]).map(row=>({
       organization_id:org.id,created_by:userId,candidate_id:row.id,job_id:searchJob.id,source:'manual',
     }));
     if(!input.length)return;
     const result=await db!.from('candidate_placements').upsert(input,{onConflict:'candidate_id,job_id',ignoreDuplicates:true}).select('id');
     if(result.error){setBulkMessage(t('השיוך הקבוצתי נכשל.','Could not assign the selected candidates.'));return;}
     setBulkSelection(new Set());setActivityVersion(version=>version+1);
     if(advanced.unassigned_job)void load();
     setBulkMessage(t('מועמדים ששויכו','Candidates assigned')+' · '+result.data.length);
   }finally{bulkPending.current=false;setBulkBusy(false);}
 }
 useEffect(()=>{
   setShortlist({});
   setShortlistError('');
   if(!searchJob||rows.length===0)return;
   let active=true;
   void db!.from('job_candidate_shortlist').select('candidate_id,review_requested,review_note').eq('job_id',searchJob.id)
     .in('candidate_id',rows.map(row=>row.id)).then(result=>{
       if(!active)return;
       if(result.error)setShortlistError(t('טעינת הרשימה הקצרה נכשלה.','Could not load the shortlist.'));
       else setShortlist(Object.fromEntries((result.data??[]).map(row=>[row.candidate_id,row])));
     });
   return()=>{active=false;};
 },[searchJob?.id,rows,activityVersion,lang]);
 async function changeShortlist(candidate:Candidate,action:'add'|'remove'|'review'){
   if(!searchJob||shortlistBusy)return;
   setShortlistBusy(candidate.id);setShortlistError('');
   try{
     const table=db!.from('job_candidate_shortlist');
     const result=action==='add'?await table.insert({job_id:searchJob.id,candidate_id:candidate.id})
       :action==='remove'?await table.delete().eq('job_id',searchJob.id).eq('candidate_id',candidate.id)
       :await table.update({review_requested:true}).eq('job_id',searchJob.id).eq('candidate_id',candidate.id);
     if(result.error){setShortlistError(t('עדכון הרשימה הקצרה נכשל.','Could not update the shortlist.'));return;}
     if(advanced.shortlist_job){G(0);void load();}
     setActivityVersion(current=>current+1);
   }finally{setShortlistBusy('');}
 }
 useEffect(()=>{
   setPlacements({});
   if(!searchJob||rows.length===0)return;
   let active=true;
   void db!.from('candidate_placements').select('id,candidate_id,status,created_at')
     .eq('organization_id',org.id).eq('job_id',searchJob.id).in('candidate_id',rows.map(row=>row.id))
     .then(result=>{if(active&&!result.error)setPlacements(Object.fromEntries((result.data??[]).map(row=>[row.candidate_id,row])));});
   return()=>{active=false;};
 },[searchJob?.id,org.id,rows,activityVersion]);
 const cardOpen=!!selected;
 const tableScroll=useListScroll(memory?.candidateScroll??localScroll.current,!cardOpen&&count!==null&&section==='pool','x');
 const [noteActionTarget,setNoteActionTarget]=useState<HTMLDivElement|null>(null);
 const [openAssignment,setOpenAssignment]=useState(false);
 const selectedCanEdit=!!selected&&cap.can('candidates.write')&&(cap.can('candidates.all')||selected.owner_id===userId);
 function workMatch(candidate:Candidate){
   const work=candidate.matched_work;
   if(!work)return null;
   return <div className="candidateExperienceMatch"><strong dir="auto">{work.company} · {work.job_title}</strong><small dir="auto">{work.started_on} – {work.ended_on??t('כיום','Present')}{work.industry?' · '+work.industry:''}</small></div>;
 }
 function resultActions(candidate:Candidate){
   const placement=placements[candidate.id];
   if(!searchJob)return null;
   const status=placement?({submitted:t('שויך','Assigned'),reviewing:t('בבדיקה','In review'),interview:t('ראיון','Interview'),offer:t('הצעה','Offer'),hired:t('התקבל','Hired'),rejected:t('נדחה','Rejected'),withdrawn:t('הוסר','Withdrawn')} as Record<string,string>)[placement.status]:null;
   const entry=shortlist[candidate.id];
   return <div className="candidateSearchActions">
     {cap.can('candidates.write')&&!placement&&searchJob.status==='open'&&<label>
       <input type="checkbox" checked={bulkSelection.has(candidate.id)} disabled={bulkBusy} onChange={event=>{
         const checked=event.target.checked;
         setBulkSelection(current=>{
           const next=new Set(current);
           if(checked)next.add(candidate.id);else next.delete(candidate.id);
           return next;
         });
       }}/>
       {t('בחירה לשיוך פנימי','Select for internal assignment')}
     </label>}
     {entry?.review_requested&&<small>{t('ממתין לחוות דעת','Review requested')}</small>}
     {entry?.review_note&&<small dir="auto">{t('חוות דעת פנימית','Internal review')} · {entry.review_note}</small>}
     {entry?.review_requested&&cap.can('jobs.manage')&&<details>
       <summary>{t('כתיבת חוות דעת','Write review')}</summary>
       <form onSubmit={async event=>{
         event.preventDefault();
         if(shortlistBusy)return;
         const note=String(new FormData(event.currentTarget).get('note')??'').trim();
         if(!note)return;
         setShortlistBusy(candidate.id);setShortlistError('');
         try{
           const result=await db!.rpc('record_shortlist_review',{job:searchJob.id,candidate:candidate.id,note});
           if(result.error)setShortlistError(t('שמירת חוות הדעת נכשלה.',' Could not save the review.'));
           else setActivityVersion(version=>version+1);
         }finally{setShortlistBusy('');}
       }}>
         <label>{t('חוות דעת פנימית','Internal review')}<textarea name="note" required maxLength={2000} rows={2}/></label>
         <button disabled={!!shortlistBusy}>{t('שמירת חוות דעת','Save review')}</button>
       </form>
     </details>}
     {cap.can('candidates.write')&&!shortlistError&&<>
       <button type="button" disabled={!!shortlistBusy} onClick={()=>void changeShortlist(candidate,entry?'remove':'add')}>
         {entry?t('הסרה מהרשימה','Remove from shortlist'):t('הוספה לרשימה קצרה','Add to shortlist')}
       </button>
       {entry&&!entry.review_requested&&<button type="button" disabled={!!shortlistBusy} onClick={()=>void changeShortlist(candidate,'review')}>{t('בקשת חוות דעת פנימית','Request internal review')}</button>}
     </>}
     {placement&&<small>{status} · {new Date(placement.created_at).toLocaleDateString(he?'he-IL':'en-US')}</small>}
     <button type="button" onClick={()=>{X(candidate);F('');T('history');}}>{t('היסטוריה והערות','History & notes')}</button>
     {placement&&<button type="button" onClick={()=>onPipeline({jobId:searchJob.id,recordId:placement.id,manual:true})}>
       {org.kind==='agency'&&searchJob.client_id?t('פתיחת תיק להכנת הפניה','Open record to prepare referral'):t('פתיחת תיק במשרה','Open record in job')}
     </button>}
     {cap.can('candidates.write')&&!placement&&searchJob.status==='open'&&<button type="button" onClick={()=>{X(candidate);F('');T('process');setOpenAssignment(true);}}>{t('שיוך למשרה הזאת','Assign to this job')}</button>}
   </div>;
 }
 return <section className={cardOpen?"orgCandidates historyWorkspace":"orgCandidates"} aria-busy={loading} data-pool-request-ms={requestInfo.ms} data-pool-status={requestInfo.status} data-pool-error-code={requestInfo.code}>{cardOpen&&<button className="candidateHistoryBack" onClick={()=>{X(null);F('')}}>{t('חזרה למאגר המועמדים','Back to candidate pool')}</button>}<div className="orgPageHeading" hidden={cardOpen}><div><span className="eyebrow">{t('מאגר הארגון','Organization pool')}</span><h1>{t('מועמדים','Candidates')}</h1><p>{count===null?t('טוען את המאגר…','Loading pool…'):`${count.toLocaleString(he?'he-IL':'en-US')} ${count===1?t('רשומה נגישה בתוצאות','accessible record in results'):t('רשומות נגישות בתוצאות','accessible records in results')}`}</p></div><div className="orgToolbar">{cap.can('candidates.write')&&<><button className="gradientButton" onClick={()=>{F('new');X(null)}}>+ {t('הוספת מועמד','Add candidate')}</button><button onClick={()=>{F('import');X(null)}}>{t('ייבוא מועמדים','Import candidates')}</button></>}<CandidateColumnSettings org={org.id} userId={userId} lang={lang} onChange={COLS}/><CandidateExport org={org.id} lang={lang}/></div></div>
 <div className="orgViewTabs" hidden={cardOpen}>{[['pool',t('כל המאגר','Candidate pool')],['access',t('בקשות גישה','Access requests')],...(cap.can('reports.read')?[['duplicates',t('כפילויות ומיזוגים','Duplicates & merges')]]:[])].map(([key,label])=><button key={key} aria-pressed={section===key} onClick={()=>{V(key);F('');X(null)}}>{label}</button>)}</div>{error&&<div><p role="status" className="message">{error}</p><button disabled={loading} onClick={()=>void load()}>{t('ניסיון חוזר','Retry')}</button></div>}
 {section==='pool'&&<>{searchJob&&!cardOpen&&<div className="candidateSearchContext">
   <div><small>{t('חיפוש עבור המשרה','Searching for job')}</small><strong dir="auto">{searchJob.title}</strong></div>
      <label><input type="checkbox" checked={advanced.shortlist_job===searchJob.id}
     onChange={event=>{ADV({...advanced,shortlist_job:event.target.checked?searchJob.id:''});G(0);}}/>{t('הרשימה הקצרה בלבד','Shortlist only')}</label>
   <label><input type="checkbox" checked={advanced.unassigned_job===searchJob.id}
     onChange={event=>{ADV({...advanced,unassigned_job:event.target.checked?searchJob.id:''});G(0);}}/>{t('ללא שיוך קודם למשרה','Exclude already assigned')}</label>
   {shortlistError&&<p role="status">{shortlistError}</p>}
   {bulkSelection.size>0&&<button type="button" disabled={bulkBusy} onClick={()=>void assignSelection()}>
     {t('שיוך פנימי של הנבחרים','Assign selected internally')} ({bulkSelection.size})
   </button>}
   {bulkMessage&&<p role="status">{bulkMessage}</p>}
   {onReturnToJob&&<button type="button" onClick={onReturnToJob}>{t('חזרה למשרה','Back to job')}</button>}
   <button type="button" onClick={()=>{if(memory){delete memory.candidateSearchJobId;memory.returnToSearchJob=false;}ADV({});Q('');S('');G(0);}}>{t('סיום חיפוש מתוך משרה','End job search')}</button>
 </div>}<div className="orgPoolFilters" hidden={cardOpen}><label>{t('חיפוש מועמד','Search candidates')}<input placeholder={t('שם, דוא״ל או טלפון','Name, email or phone')} value={query} onChange={e=>Q(e.target.value)}/></label>{org.kind==='agency'&&<label>{t('תצוגת מאגר','Pool view')}<select value={pool} onChange={e=>{P(e.target.value);G(0)}}><option value="all">{t('כל המאגר','All accessible')}</option><option value="mine">{t('המועמדים שלי','My candidates')}</option><option value="shared">{t('משותפים','Shared')}</option><option value="personal">{t('אישיים','Personal')}</option></select></label>}</div>
 <details className="detailPanel" hidden={cardOpen} open={advancedOpen} onToggle={event=>setAdvancedOpen(event.currentTarget.open)}><summary>{t('חיפוש מתקדם והשלמת מידע','Advanced search and missing information')}</summary><div className="orgPoolFilters">{[['company','חברה בניסיון התעסוקתי','Employer in work experience'],['city','עיר מגורים','City'],['region','אזור מגורים','Region'],['availability_text','זמינות ומשמרות','Availability and shifts'],['driving_license','רישיון נהיגה','Driving licence'],['skill','כישור מקצועי','Professional skill'],['experience_text','מילה או ביטוי בתיאור הניסיון','Word or phrase in work experience'],['role','תפקיד מבוקש פעיל','Active desired role'],['domain','תחום מקצועי','Domain'],['language','שפה','Language'],['experience_min','ניסיון מינימלי בשנים','Minimum experience years'],['experience_max','ניסיון מקסימלי בשנים','Maximum experience years'],['salary_ceiling','ציפיית שכר עד','Expected minimum salary up to'],['updated_since','עודכן מאז','Updated since']].map(([key,he,en])=><label key={key}>{t(he,en)}<input value={advanced[key]??''} maxLength={key==='experience_text'?200:undefined} type={key==='updated_since'?'date':['experience_min','experience_max','salary_ceiling'].includes(key)?'number':'text'} min="0" max={['experience_min','experience_max'].includes(key)?80:undefined} onChange={e=>{ADV({...advanced,[key]:e.target.value});G(0)}}/></label>)}<label>{t('חיפוש חברה לפי','Employer search scope')}<select value={advanced.company_scope??'all'} onChange={e=>{ADV({...advanced,company_scope:e.target.value});G(0)}}><option value="all">{t('נוכחי וקודמים','Current and previous')}</option><option value="current">{t('מעסיק נוכחי','Current employer')}</option><option value="previous">{t('מעסיקים קודמים','Previous employers')}</option></select></label></div> <fieldset className="candidateWorkFilters"><legend>{t('התאמה לאותו מקום עבודה','Match the same employment record')}</legend>
   <div className="orgPoolFilters">
     {[
       ['work_company',t('חברות (מופרדות בנקודה-פסיק)','Employers (separate with semicolons)'),'text'],
       ['work_industry',t('ענף','Industry'),'text'],
       ['work_title',t('תפקיד קודם או נוכחי','Role held'),'text'],
       ['work_duties',t('אחריות או כלי עבודה','Responsibilities or tools'),'text'],
       ['work_since',t('ניסיון רלוונטי מאז','Relevant experience since'),'date'],
       ['work_months',t('חודשי ניסיון באותו תפקיד','Months in this role'),'number'],
     ].map(([key,label,type])=><label key={key}>{label}<input type={type} min={type==='number'?0:undefined} max={type==='number'?960:undefined} value={advanced[key]??''}
       onChange={event=>{ADV({...advanced,[key]:event.target.value});G(0);}}/></label>)}
   </div>
 </fieldset>
 <fieldset className="candidateWorkFilters"><legend>{t('חיפוש ביטויים לפי שדה','Search phrases by field')}</legend>
   <div className="orgPoolFilters">
     <label>{t('ביטויים (מופרדים בנקודה-פסיק)','Phrases (separate with semicolons)')}<input maxLength={400} value={advanced.field_terms??''} onChange={event=>{ADV({...advanced,field_terms:event.target.value});G(0);}}/></label>
     <label>{t('התאמה','Match')}<select value={advanced.field_logic??'all'} onChange={event=>{ADV({...advanced,field_logic:event.target.value});G(0);}}>
       <option value="all">{t('כל הביטויים','All phrases')}</option>
       <option value="any">{t('אחד מהביטויים','Any phrase')}</option>
       <option value="none">{t('ללא הביטויים','Exclude phrases')}</option>
     </select></label>
     <label>{t('שדה','Field')}<select value={advanced.field_scope??'all'} onChange={event=>{ADV({...advanced,field_scope:event.target.value});G(0);}}>
       <option value="all">{t('כל השדות המקצועיים','All professional fields')}</option>
       <option value="company">{t('חברות','Employers')}</option>
       <option value="skills">{t('כישורים','Skills')}</option>
       <option value="duties">{t('תיאור ניסיון','Experience description')}</option>
       <option value="title">{t('כותרת מקצועית','Professional headline')}</option>
     </select></label>
   </div>
 </fieldset><p>{t('חיפוש חברה מבוסס על מעסיקים שהוזנו בפרופיל. אינו מחפש במאגרים של ארגונים אחרים.','Employer search uses recorded work experience, not other organizations’ private pools.')}</p><label><input type="checkbox" checked={advanced.incomplete==='true'} onChange={e=>{ADV({...advanced,incomplete:String(e.target.checked)});G(0)}}/>{t('דורשים השלמה: עיר, תיאור מקצועי או מצב חיפוש חסרים','Needs completion: city, professional headline or search status missing')}</label><button onClick={()=>{ADV({});Q('');P('all');G(0)}}>{t('ניקוי סינון','Clear filters')}</button><CandidateSavedFilters org={org.id} userId={userId} lang={lang} active={advancedOpen&&!cardOpen} jobId={searchJob?.id} jobs={jobs}
 filters={{...advanced,query:search,pool}} onApply={(f,savedJob)=>{if(memory)memory.candidateSearchJobId=savedJob;const {query:term='',pool:scope='all',...rest}=f;Q(term);S(term);P(scope);ADV(rest);G(0)}}/></details>
 <div className={'orgPoolLayout '+(cardOpen?'historyMode':panel==='import'?'importMode':panel?'withInspector':'')}><div className="orgTablePanel" hidden={cardOpen}><div className="workflowMobilePool"><label>{t('מיון מועמדים','Sort candidates')}<select value={sort.key} onChange={e=>{SORT({key:e.target.value as CandidateColumn,direction:sort.direction});G(0)}}>{columns.map(key=><option key={key} value={key}>{candidateColumns.find(c=>c[0]===key)![he?1:2]}</option>)}</select></label><button type="button" onClick={()=>{SORT({...sort,direction:sort.direction==='asc'?'desc':'asc'});G(0)}}>{sort.direction==='asc'?t('סדר עולה','Ascending'):t('סדר יורד','Descending')}</button>{rows.map(c=><article key={c.id}><button className="candidateNameButton" onClick={()=>{X(c);F('');T('details');setOpenAssignment(false);window.requestAnimationFrame(()=>window.scrollTo(0,0));}}><UiIcon name="person"/><b dir="auto">{c.full_name}</b></button>{workMatch(c)}<ExperienceMatch text={experienceMatches.get(c.id)} lang={lang}/>{resultActions(c)}{org.kind==='agency'&&<span className="badge">{c.visibility==='shared'?t('מאגר משותף','Shared pool'):t('מאגר אישי','Personal pool')}</span>}<small>{c.updated_at&&t('עדכון אחרון','Last updated')+' · '+new Date(c.updated_at).toLocaleDateString(he?'he-IL':'en-US')}</small></article>)}</div><div className="orgTableScroll" ref={tableScroll}><table><thead><tr>{columns.map(key=><th key={key} scope="col" aria-sort={sort.key===key?(sort.direction==='asc'?'ascending':'descending'):'none'}><button className="candidateSortButton" onClick={()=>{SORT({key,direction:sort.key===key&&sort.direction==='asc'?'desc':'asc'});G(0)}}>{candidateColumns.find(c=>c[0]===key)![he?1:2]} <span aria-hidden="true">{sort.key===key?(sort.direction==='asc'?'↑':'↓'):'↕'}</span></button></th>)}</tr></thead><tbody>{rows.map(c=><tr key={c.id} aria-selected={selected?.id===c.id}>{columns.map(key=><td key={key}>{key==='name'?<><button className="candidateNameButton" onClick={()=>{X(c);F('');T('details');setOpenAssignment(false);window.requestAnimationFrame(()=>window.scrollTo(0,0));}}><UiIcon name="person"/><b dir="auto">{c.full_name}</b></button>{workMatch(c)}<ExperienceMatch text={experienceMatches.get(c.id)} lang={lang}/>{resultActions(c)}</>:key==='phone'?<bdi>{c.phone||'—'}</bdi>:key==='email'?<bdi>{c.email||'—'}</bdi>:key==='created_at'||key==='updated_at'?(c[key]?<time dateTime={c[key]} title={new Date(c[key]!).toLocaleString(he?'he-IL':'en-US')}>{new Date(c[key]!).toLocaleDateString(he?'he-IL':'en-US')}</time>:'—'):key==='pool'?<span className="badge">{c.visibility==='shared'?t('משותף','Shared'):t('אישי','Personal')}</span>:c.owner_id===userId?t('אני','Me'):members.find(m=>m.user_id===c.owner_id)?.display_name??t('חבר צוות','Team member')}</td>)}</tr>)}</tbody></table></div>{loading&&<p role="status">{t('טוען…','Loading…')}</p>}{!loading&&!rows.length&&<div className="orgEmpty"><UiIcon name="team" size={32}/><h2>{search||pool!=='all'||Object.entries(advanced).some(([key,value])=>!['field_logic','field_scope','company_scope'].includes(key)&&value.trim()&&value!=='false')?t('אין מועמדים התואמים לסינון','No candidates match these filters'):t('כאן מתחיל מאגר המועמדים','Start your candidate pool')}</h2><p>{t('אפשר להוסיף מועמד או לייבא קובץ. יוצגו רק רשומות המותרות לצפייה לפי הרשאתך.','Add a candidate or import a file. Only records permitted by your access will appear.')}</p></div>}<div className="orgPagination"><button disabled={page===0||loading} onClick={()=>G(page-1)}>{t('הקודם','Previous')}</button><span>{page+1} / {Math.max(1,Math.ceil((count??0)/25))}</span><button disabled={loading||(page+1)*25>=(count??0)} onClick={()=>G(page+1)}>{t('הבא','Next')}</button></div></div>
 {(selected||panel)&&<aside className={'candidateInspector '+(cardOpen?'historyInspector':'')} aria-label={t('כרטיס מועמד ופעולות','Candidate details and actions')}><button className="inspectorClose" onClick={()=>{X(null);F('')}}>{t('סגירה','Close')} ×</button>
 {selected&&<><div className="candidateCardHeader"><CandidateHistoryIdentity key={selected.id} candidate={selected.id} name={selected.full_name} visibility={org.kind==='agency'?selected.visibility:'shared'} lang={lang}/>{tab==='history'?<div className="candidateCardActions" ref={setNoteActionTarget}/>:tab!=='process'&&cap.can('candidates.write')&&<div className="candidateCardActions"><button className="gradientButton" onClick={()=>{setOpenAssignment(true);T('process')}}>{t('שיוך למשרה','Assign to job')}</button></div>}</div><div className="orgViewTabs">{[['details',t('פרטים','Details')],['professional',t('פרופיל מקצועי','Professional profile')],['correspondence',t('התכתבויות','Correspondence')],['documents',t('מסמכים','Documents')],['history',t('היסטוריה ופעילות','History & activity')],['process',t('תהליך גיוס','Recruitment')]].map(([key,label])=><button key={key} aria-pressed={tab===key} onClick={()=>{setOpenAssignment(false);T(key)}}>{label}</button>)}</div>{tab==='details'&&<><div className="workflowNext"><strong>{t('אחראי בכרטיס','Candidate owner')}</strong><span dir="auto">{selected.owner_id===userId?t('אני','Me'):members.find(member=>member.user_id===selected.owner_id)?.display_name??t('חבר צוות','Team member')}</span></div><CandidateNextAction key={selected.id} org={org.id} candidate={selected.id} jobs={jobs} lang={lang} onOpen={onPipeline}/><dl><dt>{t('דוא״ל','Email')}</dt><dd><bdi>{selected.email}</bdi></dd><dt>{t('טלפון','Phone')}</dt><dd><bdi>{selected.phone||t('לא הוזן','Not provided')}</bdi></dd><dt>{t('נוסף למאגר','Added to pool')}</dt><dd>{new Date(selected.created_at).toLocaleDateString(he?'he-IL':'en-US')}</dd></dl>{selectedCanEdit&&<CandidateEditor key={selected.id} candidate={selected} agency={org.kind==='agency'} lang={lang} onSaved={()=>void load()}/>}<details><summary>{t('ניהול אחריות למועמד','Candidate ownership')}</summary>{cap.can('candidates.all')?<CandidateTransfer org={org.id} candidate={selected.id} owner={selected.owner_id} lang={lang} onSaved={()=>void load()}/>:<p>{t('נדרשת הרשאה לניהול אחריות.','Ownership management permission required.')}</p>}</details></>}{tab==='history'&&<CandidateActivity key={org.id+':'+selected.id} candidate={selected.id} lang={lang} noteActionTarget={noteActionTarget} onDocuments={()=>T('documents')}/>}{tab==='correspondence'&&<CandidateCorrespondence key={selected.id} candidate={selected.id} lang={lang} onPipeline={()=>onPipeline()}/ >}{tab==='professional'&&<><CandidateProfessional id={selected.id} lang={lang} canEdit={selectedCanEdit} onSaved={()=>void load()}/><CandidateWorkHistory key={selected.id} candidate={selected.id} editable={selectedCanEdit} lang={lang} onSaved={()=>void load()}/></>}{tab==='documents'&&<CandidateDocuments org={org.id} candidate={selected.id} userId={userId} lang={lang} onFilled={()=>void load()}/ >}{tab==='process'&&<>{cap.can('candidates.write')&&<CandidateJobAssignment key={selected.id} orgId={org.id} userId={userId} candidateId={selected.id} jobs={jobs} agency={org.kind==='agency'} lang={lang} onOpen={onPipeline} initiallyOpen={openAssignment} initialJobId={searchJob?.id} onAssigned={()=>setActivityVersion(version=>version+1)}/>}<button onClick={()=>onPipeline()}>{t('פתיחת סביבת הגיוס','Open recruitment workspace')}</button></>}</>}
 {panel==='import'&&<><LargeCandidateImport org={org.id} kind={org.kind} lang={lang} onSaved={()=>void load()}/ ><details><summary>{t('ייבוא מצומצם עם מסמכי קו״ח','Small import with CV documents')}</summary><BulkImport org={org.id} kind={org.kind} userId={userId} lang={lang} onSaved={()=>void load()}/ ></details></>}
 {panel==='new'&&<form onSubmit={async e=>{e.preventDefault();B(true);E('');const f=new FormData(e.currentTarget);const r=await db!.from('candidates').insert({organization_id:org.id,owner_id:userId,full_name:String(f.get('name')).trim(),email:String(f.get('email')).trim(),phone:String(f.get('phone')).trim(),visibility:String(f.get('pool'))}).select('id,owner_id,full_name,email,phone,visibility,created_at').single();B(false);if(r.error)E(r.error.code==='23505'?t('המועמד כבר קיים בארגון. ניתן לבקש גישה.','Candidate exists in this organization. You can request access.'):t('הוספת המועמד נכשלה. בדוק פרטים והרשאה.','Unable to add candidate. Check fields and permission.'));else{F('');X(r.data);T('details');await load()}}}><h2>{t('הוספת מועמד','Add candidate')}</h2><label>{t('שם מלא','Full name')}<input name="name" required maxLength={160}/></label><label>{t('דוא״ל','Email')}<input type="email" name="email" maxLength={254}/></label><label>{t('טלפון','Phone')}<input type="tel" name="phone" maxLength={40}/></label><label>{t('מאגר','Pool')}<select name="pool" defaultValue={org.kind==='agency'?'personal':'shared'}><option value="shared">{t('משותף','Shared')}</option>{org.kind==='agency'&&<option value="personal">{t('אישי','Personal')}</option>}</select></label><button className="gradientButton" disabled={busy}>{t('שמירה','Save')}</button></form>}
 </aside>}</div></>}
 {section==='duplicates'&&<><CandidateDuplicates org={org.id} lang={lang} onCompare={async p=>{PAIR(p);const r=await db!.from('candidates').select('id,owner_id,full_name,email,phone,visibility,created_at').eq('organization_id',org.id).in('id',[p.source,p.target]);if(r.error)E(t('טעינת הרשומות להשוואה נכשלה','Unable to load comparison records'));else MR(r.data??[])}}/>{cap.can('candidates.merge')&&<details open={!!pair}><summary>{t('השוואה, מיזוג ושחזור','Compare, merge and restore')}</summary><CandidateMerge initialPair={pair} org={org.id} candidates={[...new Map([...rows,...mergeRows].map(c=>[c.id,c])).values()]} lang={lang} onSaved={()=>void load()}/></details>}</>}
 {section==='access'&&<AccessRequests org={org.id} lang={lang} canWrite={cap.can('candidates.write')} canManage={cap.can('candidates.all')}/ >}
 </section>
}
function ExperienceMatch({text,lang}:{text?:string;lang:'he'|'en'}) {
 if(!text)return null;
 return <div className="candidateExperienceMatch">
   <strong>{lang==='he'?'מתוך תיאור הניסיון':'From work experience'}</strong>
   <span dir="auto">{text}</span>
 </div>;
}
function AccessRequests({org,lang,canWrite,canManage}:{org:string;lang:'he'|'en';canWrite:boolean;canManage:boolean}){const t=(a:string,b:string)=>lang==='he'?a:b,[rows,R]=useState<{id:string;email:string;status:string}[]>([]),[show,S]=useState(false),[error,E]=useState('');async function load(){const r=await db!.from('access_requests').select('id,email,status').eq('organization_id',org).order('created_at',{ascending:false});if(r.error)E(t('טעינת הבקשות נכשלה','Unable to load requests'));else R(r.data??[])}useEffect(()=>{void load()},[org]);return <section className="detailPanel"><h2>{t('בקשות גישה למועמדים','Candidate access requests')}</h2>{canWrite&&<button onClick={()=>S(!show)}>{t('בקשת גישה חדשה','New access request')}</button>}{show&&<form onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget),u=await db!.auth.getUser();const r=await db!.from('access_requests').insert({organization_id:org,requester_id:u.data.user?.id,email:String(f.get('email')).trim().toLowerCase()});if(r.error)E(t('שמירת הבקשה נכשלה','Unable to save request'));else{S(false);await load()}}}><label>{t('דוא״ל מועמד','Candidate email')}<input type="email" name="email" required/></label><button>{t('שליחת בקשה','Submit request')}</button></form>}{rows.map(r=><article className="dataRow" key={r.id}><bdi>{r.email}</bdi><span>{({pending:t('ממתינה','Pending'),approved:t('אושרה','Approved'),denied:t('נדחתה','Denied')} as Record<string,string>)[r.status]}</span>{canManage&&r.status==='pending'&&[true,false].map(approve=><button key={String(approve)} onClick={async()=>{const result=await db!.rpc('resolve_access',{request_id:r.id,approve});if(result.error)E(t('ההחלטה לא נשמרה','Unable to save decision'));else await load()}}>{approve?t('אישור','Approve'):t('דחייה','Deny')}</button>)}</article>)}{!rows.length&&<p>{t('אין בקשות להצגה','No requests to display')}</p>}{error&&<p role="status">{error}</p>}</section>}
