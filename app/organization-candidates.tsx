'use client';
import {sourcePeriodStart} from '../lib/employer-pool-results.mjs';
import CandidateNextAction from './candidate-next-action';
import CandidateOverview from './candidate-overview';
import CandidateArchive,{CandidateDeleteDialog,type ArchiveSelection} from './candidate-archive';
import {useCandidateCardContext} from '../lib/candidate-card-context';
import {CandidatePoolQueue,PoolActionForm,type PoolAction} from './candidate-pool-actions';
import {CandidateMatch,CandidatePoolDetail,CandidatePoolRowActions,CandidatePoolToolbar,type PoolCandidate,type PoolSort} from './candidate-pool-presentation';
import {WebsiteIntakeList} from './organization-website-intake';
import {candidatePoolScope} from '../lib/candidate-pool-scope.mjs';
import CandidateActivity,{CandidateHistoryIdentity} from './candidate-activity';
import CandidateJobAssignment from './candidate-job-assignment';
import {defaultCandidatePoolSort,type HiringTarget,type RecruitmentListMemory} from '../lib/recruitment-context';
import type {OrganizationJob} from './models';
import {useListScroll} from '../lib/use-list-scroll';
import {requestCandidatePool} from '../lib/candidate-pool-request.mjs';
import CandidateCorrespondence from './candidate-correspondence';import dynamic from 'next/dynamic';import {useEffect,useRef,useState} from 'react';import {db} from '../lib/supabase';import {useCapabilities} from '../lib/workspace-permissions';import CandidateEditor from './candidate-editor';import CandidateColumnSettings,{candidateColumns,defaultCandidateColumns,type CandidateColumn} from './candidate-column-settings';import CandidateSavedFilters from './candidate-saved-filters';import CandidateProfessional from './candidate-professional';import CandidateDocuments from './candidate-documents';import {CandidateTransfer,CandidateExport} from './candidate-actions';import CandidateDuplicates from './candidate-duplicates';import CandidateMerge from './candidate-merge';import UiIcon from './ui-icon';
const OrganizationMigration=dynamic(()=>import('./organization-migration'));
type Candidate=PoolCandidate;
export default function OrganizationCandidates({org,userId,lang,onPipeline,jobs=[],memory,active=true,jump,onReturnToJob}:{org:{id:string;kind:string};userId:string;lang:'he'|'en';onPipeline:(target?:HiringTarget)=>void;jobs?:OrganizationJob[];memory?:RecruitmentListMemory;active?:boolean;jump?:{id:string;jobId:string;jobTitle:string;clientName?:string};onReturnToJob?:()=>void}){
 const stored=memory?.candidates;
 const localScroll=useRef({page:0,box:0});
 const he=lang==='he',t=(a:string,b:string)=>he?a:b,cap=useCapabilities(org.id);const [requestedSort,SORT]=useState<PoolSort>(stored?.sort??defaultCandidatePoolSort),[columns,COLS]=useState<CandidateColumn[]>(defaultCandidateColumns),[rows,R]=useState<Candidate[]>([]),[count,C]=useState<number|null>(null),[query,Q]=useState(stored?.query??''),[search,S]=useState(stored?.query??''),[pool,P]=useState(stored?.pool??'all'),[advanced,ADV]=useState<Record<string,string>>(stored?.advanced??{}),[page,G]=useState(stored?.page??0),[selected,X]=useState<Candidate|null>(null),[panel,F]=useState(''),[tab,T]=useState('overview'),[section,V]=useState(stored?.section??'pool'),[advancedOpen,setAdvancedOpen]=useState(stored?.advancedOpen??false),[error,E]=useState(''),[busy,B]=useState(false),[loading,L]=useState(false),[members,M]=useState<{user_id:string;display_name:string;role:string;status:string}[]>([]),[pair,PAIR]=useState<{source:string;target:string}>(),[mergeRows,MR]=useState<Candidate[]>([]);const sequence=useRef(0),activeRequest=useRef<AbortController|null>(null);const [requestInfo,RI]=useState<{ms:number;status:number;code?:string}>({ms:0,status:0});
 const [pageSize,setPageSize]=useState<20|50>(stored?.pageSize??20);
 const [display,setDisplay]=useState<'compact'|'detailed'>(stored?.display??'compact');
 const [poolAction,setPoolAction]=useState<{type:PoolAction;candidate:Candidate}|null>(null);
 const [actionMessage,setActionMessage]=useState('');
 const canArchive=cap.can('organization.manage');
 const [bulkSelection,setBulkSelection]=useState<{key:string;ids:Set<string>}>({key:'',ids:new Set()});
 const [dragSelecting,setDragSelecting]=useState(false);
 const selectionDrag=useRef<{key:string;from:number;checked:boolean;active:boolean;dragged:boolean}|null>(null);
 useEffect(()=>{
   const clear=()=>{selectionDrag.current=null;setDragSelecting(false)};
   const finish=()=>{if(selectionDrag.current)selectionDrag.current.active=false;setDragSelecting(false)};
   window.addEventListener('pointerdown',clear,true);
   window.addEventListener('pointerup',finish);
   window.addEventListener('pointercancel',clear);
   window.addEventListener('blur',clear);
   return ()=>{
     window.removeEventListener('pointerdown',clear,true);
     window.removeEventListener('pointerup',finish);
     window.removeEventListener('pointercancel',clear);
     window.removeEventListener('blur',clear);
   };
 },[]);
 const [archivePrompt,setArchivePrompt]=useState<ArchiveSelection[]|null>(null);
 const [archiveBusy,setArchiveBusy]=useState(false);
 const [archiveError,setArchiveError]=useState('');
 const [archiveNotice,setArchiveNotice]=useState('');
 useEffect(()=>{setBulkSelection({key:'',ids:new Set()});setArchivePrompt(null);setArchiveNotice('')},[org.id,userId]);
 const [noteCounts,setNoteCounts]=useState<Record<string,number>>({});
 const nextPage=useRef<number|null>(null);
 const hasJobRole=Boolean(advanced.job_title?.trim());
 const sort=hasJobRole||requestedSort.key!=='relevance'?requestedSort:{key:'name',direction:'asc'} as const;
 const requestKey=JSON.stringify([org.id,userId,page,pool,search,advanced,sort.key,sort.direction,lang,pageSize]);
 const [loadedKey,setLoadedKey]=useState('');
 const rowsAreCurrent=loadedKey===requestKey&&query===search;
 const selectionKey=JSON.stringify([requestKey,query]);
 useEffect(()=>{setBulkSelection(current=>current.key===selectionKey?current:{key:selectionKey,ids:new Set()})},[selectionKey]);
 const picked=rowsAreCurrent&&bulkSelection.key===selectionKey?rows.filter(row=>bulkSelection.ids.has(row.id)):[];
 useEffect(()=>{if(query===search)return;const timer=setTimeout(()=>{S(query);G(0)},250);return()=>clearTimeout(timer)},[query,search]);
 useEffect(()=>{if(memory)memory.candidates={query,pool,advanced,page,sort,section,advancedOpen,pageSize,display}},[memory,query,pool,advanced,page,sort,section,advancedOpen,pageSize,display]);
 async function load(){const version=++sequence.current;activeRequest.current?.abort();const controller=new AbortController();activeRequest.current=controller;const started=performance.now();L(true);E('');const r=await requestCandidatePool(db!,{org:org.id,filters:{...advanced,query:search,pool:candidatePoolScope(org.kind,pool),sort_by:sort.key,sort_direction:sort.direction,ui_lang:lang,page_size:String(pageSize)},page},controller.signal);if(version!==sequence.current||controller.signal.aborted)return;RI({ms:Math.round(performance.now()-started),status:r.status,code:r.error?.code});L(false);if(r.error){
   nextPage.current=null;
   E(t('טעינת המאגר נכשלה.','Unable to load candidate pool.'));
 }else{
   const nextRows:Candidate[]=r.data.rows??[];
   R(nextRows);C(r.data.count);setLoadedKey(requestKey);
   if(nextPage.current===page){
     nextPage.current=null;
     if(nextRows[0])openCard(nextRows[0],tab==='professional'?'professional':'overview');
     else G(Math.max(0,page-1));
   }else if(selected){
     const fresh=nextRows.find(candidate=>candidate.id===selected.id);
     if(fresh)X(fresh);
   }
 }}
 useEffect(()=>{void load();return()=>{sequence.current++;activeRequest.current?.abort()}},[org.id,userId,page,pool,search,JSON.stringify(advanced),sort.key,sort.direction,lang,pageSize]);useEffect(()=>{if(cap.can('team.configure'))void db!.rpc('team_directory',{org:org.id}).then(r=>M(r.error?[]:r.data??[]))},[org.id,cap.list.join(',')]);useEffect(()=>{const close=(e:KeyboardEvent)=>{if(active&&e.key==='Escape'){setPoolAction(null);F('');X(null)}};document.addEventListener('keydown',close);return()=>document.removeEventListener('keydown',close)},[active]);
 const cardOpen=!!selected;
 const activeSearchTerms=[
   ['experience_query',t('ניסיון תעסוקתי','Work experience')],
   ['company',t('חברה','Employer')],
   ['previous_role',t('תפקיד קודם','Previous role')],
   ['skill',t('כישור','Skill')],
   ['job_title',t('תפקיד במשרה','Job role')],
   ['created_after',t('חדשים מאז הבדיקה','New since last check')],
 ].filter(([key])=>advanced[key]?.trim());
 const tableScroll=useListScroll(memory?.candidateScroll??localScroll.current,active&&!cardOpen&&count!==null&&section==='pool',display==='compact'?'x':'y');
 const [noteActionTarget,setNoteActionTarget]=useState<HTMLDivElement|null>(null);
 const [openAssignment,setOpenAssignment]=useState(false);
 function openCard(candidate:Candidate,mode:'overview'|'professional'='overview'){
   X(candidate);F('');T(mode);setOpenAssignment(false);setPoolAction(null);
   window.requestAnimationFrame(()=>window.scrollTo({top:0,behavior:'instant'}));
 }
 async function openExact(id:string){
   const result=await db!.rpc('read_organization_candidate',{candidate:id});
   if(result.error||result.data?.organization_id!==org.id){E(t('לא ניתן לפתוח את הכרטיס.','Unable to open this candidate.'));return;}
   openCard(result.data);
 }
 const handledJump=useRef<typeof jump>(undefined);
 useEffect(()=>{
   if(!active||!jump||handledJump.current===jump||!db)return;
   const request=new AbortController();
   void db.rpc('read_organization_candidate',{candidate:jump.id}).abortSignal(request.signal).then(result=>{
     if(request.signal.aborted)return;
     handledJump.current=jump;
     if(result.error||result.data?.organization_id!==org.id){E(t('לא ניתן לפתוח את הכרטיס.','Unable to open this candidate.'));return;}
     openCard(result.data);
   });
   return()=>request.abort();
 },[active,jump,org.id]);
 function openNext(){
   const index=rows.findIndex(candidate=>candidate.id===selected?.id);
   if(index<0||loading||!rowsAreCurrent)return;
   if(rows[index+1])openCard(rows[index+1],tab==='professional'?'professional':'overview');
   else if((page+1)*pageSize<(count??0)){nextPage.current=page+1;G(page+1);}
 }
 const selectedIndex=rows.findIndex(candidate=>candidate.id===selected?.id);
 const sourcePeriod=advanced.source_updated_until?null:
   ([0,7,30] as const).find(days=>sourcePeriodStart(days)===(advanced.source_updated_since??''))??null;
 function applyDate(days:0|7|30){
   const since=sourcePeriodStart(days);
   ADV(previous=>({...previous,source_updated_since:since,source_updated_until:''}));G(0);
 }
 function showAction(type:PoolAction,candidate:Candidate){
   setActionMessage('');setPoolAction({type,candidate});
 }
 function choose(candidates:Candidate[],checked:boolean){
   if(!rowsAreCurrent||archiveBusy)return;
   setBulkSelection(current=>{
     const ids=new Set(current.key===selectionKey?current.ids:[]);
     for(const candidate of candidates){
       if(checked)ids.add(candidate.id);else ids.delete(candidate.id);
     }
     return {key:selectionKey,ids};
   });
 }
 function beginArchive(candidates:ArchiveSelection[]){
   if(!canArchive||archiveBusy||!candidates.length)return;
   setArchiveNotice('');
   setArchiveError('');
   setArchivePrompt(candidates);
 }
 async function moveToArchive(){
   if(!canArchive||archiveBusy||!archivePrompt)return;
   setArchiveBusy(true);
   setArchiveError('');
   try{
     const response=await db!.rpc('set_organization_candidate_archived',{
       org:org.id,candidate_ids:archivePrompt.map(candidate=>candidate.id),archive:true,
     });
     if(response.error)throw response.error;
     setArchiveNotice(t('הכרטיסים שנבחרו נמצאים בארכיון.','The selected candidates are in the archive.'));
     setArchivePrompt(null);
     setBulkSelection({key:'',ids:new Set()});
     if(selected&&archivePrompt.some(candidate=>candidate.id===selected.id)){X(null);F('');}
     const visibleArchived=rows.filter(row=>archivePrompt.some(candidate=>candidate.id===row.id)).length;
     if(page>0&&visibleArchived===rows.length)G(page-1);
     else await load();
   }catch{
     setArchiveError(t('הפעולה לא הושלמה. בדקו את הבחירה ונסו שוב.','The action could not be completed. Review the selection and try again.'));
   }finally{setArchiveBusy(false);}
 }
 function isPicked(candidate:Candidate){
   return picked.some(row=>row.id===candidate.id);
 }
 function selectionBox(candidate:Candidate,index:number){
   const checked=isPicked(candidate);
   return <input type="checkbox" className="candidateSelectBox" checked={checked}
     disabled={archiveBusy} aria-label={t('בחירת מועמד','Select candidate')+' '+candidate.full_name}
     onPointerDown={event=>{
       selectionDrag.current=event.pointerType==='mouse'&&event.button===0
         ?{key:selectionKey,from:index,checked:!checked,active:true,dragged:false}:null;
     }}
     onPointerEnter={event=>{
       const drag=selectionDrag.current;
       if(!drag?.active||drag.key!==selectionKey||event.pointerType!=='mouse'||event.buttons!==1||drag.from===index)return;
       if(!drag.dragged)setDragSelecting(true);
       choose(rows.slice(Math.min(drag.from,index),Math.max(drag.from,index)+1),drag.checked);
       drag.from=index;
       drag.dragged=true;
     }}
     onClick={event=>{
       if(event.detail>0&&selectionDrag.current?.dragged)event.preventDefault();
       selectionDrag.current=null;
     }}
     onChange={event=>choose([candidate],event.target.checked)}/>;
 }
 const roleFilter=advanced.headline_exact;
 function filterByRole(role:string){
   ADV(current=>({...current,headline_exact:role}));
   G(0);
 }
 const tableColumns=columns.flatMap<CandidateColumn|'role'>(key=>key==='name'?['name','role'] as const:[key]);
 const selectAllLabel=t('בחירת כל המועמדים בעמוד','Select all candidates on this page');
 function selectAllBox(){
   return <input type="checkbox" className="candidateSelectBox"
     aria-label={selectAllLabel} title={selectAllLabel} checked={rows.length>0&&picked.length===rows.length}
     disabled={archiveBusy||!rowsAreCurrent||rows.length===0}
     ref={input=>{if(input)input.indeterminate=picked.length>0&&picked.length<rows.length}}
     onChange={event=>choose(rows,event.target.checked)}/>;
 }
 function rowActions(candidate:Candidate){
   return <CandidatePoolRowActions candidate={candidate} lang={lang} notes={noteCounts[candidate.id]}
     contextual={!dragSelecting&&picked.length===1&&isPicked(candidate)}
     canWrite={cap.can('candidates.write')} canReview={cap.can('candidates.write')&&(cap.can('candidates.all')||cap.can('candidates.team'))}
     onAction={showAction} onPreview={value=>openCard(value)}
     onDelete={canArchive?()=>beginArchive([candidate]):undefined}/>;
 }
 useEffect(()=>{
   if(!rows.length)return;
   let active=true;
   void db!.rpc('candidate_pool_note_counts',{org:org.id,candidates:rows.map(candidate=>candidate.id)}).then(result=>{
     if(active&&!result.error)setNoteCounts(result.data??{});
   });
   return()=>{active=false};
 },[org.id,rows,actionMessage]);
 const [cardRevision,setCardRevision]=useState(0);
 const cardProfile=useCandidateCardContext(org.id,selected?.id,cardRevision);
 const refreshCard=()=>{setCardRevision(value=>value+1);void load()};
 const coordinator=cardProfile?.coordinator_name?.trim()||
   (selected?.owner_id===userId?t('אני','Me'):t('חבר צוות','Team member'));
 const selectedCanEdit=!!selected&&cap.can('candidates.write')&&(cap.can('candidates.all')||selected.owner_id===userId);
 return <section className={cardOpen?"orgCandidates historyWorkspace":"orgCandidates"} aria-busy={loading||(!error&&!rowsAreCurrent)} data-pool-request-ms={requestInfo.ms} data-pool-status={requestInfo.status} data-pool-error-code={requestInfo.code}>{cardOpen&&<nav className="candidateCardNav" aria-label={t('ניווט בכרטיס מועמד','Candidate card navigation')}><button type="button" className="candidateCardBack" onClick={()=>{X(null);F('')}}><UiIcon name="arrow-forward" size={16}/>{t('חזרה למאגר המועמדים','Back to candidate pool')}</button>{jump&&selected?.id===jump.id&&onReturnToJob&&<button type="button" onClick={onReturnToJob}>{t('חזרה למשרה','Back to job')} · <bdi>{[jump.clientName,jump.jobTitle].filter(Boolean).join(' · ')}</bdi></button>}{section==='pool'&&selectedIndex>=0&&<button type="button" disabled={loading||!rowsAreCurrent||(selectedIndex===rows.length-1&&(page+1)*pageSize>=(count??0))} onClick={openNext}>{t('למועמד הבא','Next candidate')}<UiIcon name="arrow-forward" size={16}/></button>}</nav>}<div className="orgPageHeading" hidden={cardOpen}><div><span className="eyebrow">{t('מאגר הארגון','Organization pool')}</span><h1>{t('מועמדים','Candidates')}</h1><p>{count===null?t('טוען את המאגר…','Loading pool…'):`${count.toLocaleString(he?'he-IL':'en-US')} ${count===1?t('רשומה נגישה בתוצאות','accessible record in results'):t('רשומות נגישות בתוצאות','accessible records in results')}`}</p></div><div className="orgToolbar">{cap.can('candidates.write')&&<><button className="gradientButton" onClick={()=>{F('new');X(null)}}>+ {t('הוספת מועמד','Add candidate')}</button></>}<CandidateColumnSettings org={org.id} userId={userId} lang={lang} onChange={COLS}/></div></div>
 {archiveNotice&&<p role="status" className="message">{archiveNotice}</p>}
 {!cardOpen&&<div className="orgPoolNavigation">
  <div className="orgViewTabs" aria-label={t('תצוגות מאגר','Pool views')}>
   {[['pool',t('כל המאגר','Candidate pool')],['saved',t('מועמדים שמורים','Saved candidates')]].map(([key,label])=>
    <button key={key} type="button" aria-pressed={section===key} onClick={()=>{V(key);F('');X(null);setBulkSelection({key:'',ids:new Set()})}}>{label}</button>)}
  </div>
  <details open={['reviews','website','access'].includes(section)||undefined}>
   <summary>{t('לטיפול','Needs attention')}</summary>
   <div className="orgToolbar">
    {[['reviews',t('בדיקות צוות','Team reviews')],['website',t('פניות מהאתר','Website inquiries')],['access',t('בקשות גישה','Access requests')]].map(([key,label])=>
     <button key={key} type="button" aria-pressed={section===key} onClick={()=>{V(key);F('');X(null)}}>{label}</button>)}
   </div>
  </details>
  {(cap.can('candidates.write')||cap.can('candidates.export')||cap.can('reports.read'))&&<details open={section==='duplicates'||section==='archive'||panel==='import'||undefined}>
   <summary>{t('ניהול המאגר','Manage pool')}</summary>
   <div className="orgToolbar">
    {cap.can('candidates.write')&&<button type="button" onClick={()=>{V('pool');F('import');X(null)}}>{t('ייבוא ומעבר','Import and migrate')}</button>}
    <CandidateExport org={org.id} lang={lang}/>
    {cap.can('reports.read')&&<button type="button" aria-pressed={section==='duplicates'} onClick={()=>{V('duplicates');F('');X(null)}}>{t('כפילויות ומיזוגים','Duplicates & merges')}</button>}
    {canArchive&&<button type="button" aria-pressed={section==='archive'} onClick={()=>{V('archive');F('');X(null);setBulkSelection({key:'',ids:new Set()})}}>{t('ארכיון מועמדים','Candidate archive')}</button>}
   </div>
  </details>}
 </div>}{error&&<div><p role="status" className="message">{error}</p><button disabled={loading} onClick={()=>void load()}>{t('ניסיון חוזר','Retry')}</button></div>}
 {(section==='pool'||cardOpen&&['website','saved','reviews'].includes(section))&&<><div className="orgPoolFilters" hidden={cardOpen}><label>{t('חיפוש מועמד','Search candidates')}<input placeholder={t('שם, דוא״ל או טלפון','Name, email or phone')} value={query} onChange={e=>Q(e.target.value)}/></label>{org.kind==='agency'&&<label>{t('תצוגת מאגר','Pool view')}<select value={pool} onChange={e=>{P(e.target.value);G(0)}}><option value="all">{t('כל המאגר','All accessible')}</option><option value="mine">{t('המועמדים שלי','My candidates')}</option><option value="shared">{t('משותפים','Shared')}</option><option value="personal">{t('אישיים','Personal')}</option></select></label>}</div>
 {!cardOpen&&!advancedOpen&&activeSearchTerms.length>0&&<div className="orgStageFilters" aria-label={t('מסנני חיפוש פעילים','Active search filters')}>{activeSearchTerms.map(([key,label])=><span className="badge" key={key}>{label} · <bdi>{advanced[key]}</bdi></span>)}</div>}
 {!cardOpen&&roleFilter&&<div className="orgStageFilters">
   <button type="button" className="candidateRoleFilter" onClick={()=>filterByRole('')}
     aria-label={t('הסרת מסנן תפקיד','Remove role filter')+' '+roleFilter}>
     {t('תפקיד','Role')}: <bdi>{roleFilter}</bdi><span aria-hidden="true">×</span>
   </button>
 </div>}
 <details className="detailPanel" hidden={cardOpen} open={advancedOpen} onToggle={event=>setAdvancedOpen(event.currentTarget.open)}><summary>{t('חיפוש מתקדם ואיתור מידע חסר','Advanced search and incomplete profiles')}</summary><div className="orgPoolFilters">{[['company','מעסיק נוכחי או קודם','Current or previous employer'],['city','עיר מגורים','City'],['region','אזור מגורים','Region'],['skill','כישור מקצועי','Professional skill'],['experience_query','מילות מפתח בניסיון התעסוקתי','Keywords in work experience'],['previous_role','תפקיד קודם','Previous role'],['role','תפקיד מבוקש','Desired role'],['domain','תחום מקצועי','Domain'],['language','שפה','Language'],['experience_min','ניסיון מינימלי (שנים)','Minimum experience (years)'],['experience_max','ניסיון מקסימלי (שנים)','Maximum experience (years)'],['salary_ceiling','ציפיית שכר עד','Expected minimum salary up to'],['updated_since','עדכון במערכת מאז','Updated in HR AI since'],['source_updated_since','עדכון במקור מתאריך','Updated at source from'],['source_updated_until','עדכון במקור עד תאריך','Updated at source until'],['job_title','תפקיד במשרה','Job role']].map(([key,he,en])=><label key={key}>{t(he,en)}<input value={advanced[key]??''} type={['updated_since','source_updated_since','source_updated_until'].includes(key)?'date':['experience_min','experience_max','salary_ceiling'].includes(key)?'number':'text'} min="0" max={['experience_min','experience_max'].includes(key)?80:undefined} onChange={e=>{ADV({...advanced,[key]:e.target.value});G(0)}}/></label>)}<label>{t('סטטוס חיפוש עבודה','Job search status')}<select value={advanced.status??''} onChange={event=>{ADV({...advanced,status:event.target.value});G(0)}}>
   <option value="">{t('כל הסטטוסים','All statuses')}</option><option value="looking">{t('מחפש עבודה','Looking')}</option>
   <option value="later">{t('פתוח להצעות בהמשך','Open to offers later')}</option><option value="not_looking">{t('לא מחפש','Not looking')}</option>
   <option value="unknown">{t('ללא סטטוס','No status')}</option></select></label><label>{t('חיפוש חברה לפי','Employer search scope')}<select value={advanced.company_scope??'all'} onChange={e=>{ADV({...advanced,company_scope:e.target.value});G(0)}}><option value="all">{t('נוכחי וקודמים','Current and previous')}</option><option value="current">{t('מעסיק נוכחי','Current employer')}</option><option value="previous">{t('מעסיקים קודמים','Previous employers')}</option></select></label></div><p>{t('החיפוש לפי מעסיק מבוסס על הניסיון התעסוקתי במאגר המועמדים של הארגון.','Employer search uses work experience recorded in your organization’s candidate pool.')}</p><label className="orgIncompleteFilter"><input type="checkbox" checked={advanced.incomplete==='true'} onChange={e=>{ADV({...advanced,incomplete:String(e.target.checked)});G(0)}}/><span>{t('רק פרופילים שחסרים בהם עיר, תיאור מקצועי או סטטוס חיפוש עבודה','Only profiles missing a city, professional headline or job search status')}</span></label><button onClick={()=>{ADV({});Q('');P('all');G(0)}}>{t('ניקוי סינון','Clear filters')}</button></details>
 {!cardOpen&&<CandidateSavedFilters org={org.id} kind={org.kind} userId={userId} lang={lang} initialOpen={memory?.candidates?.savedSearchesOpen}
   filters={Object.fromEntries(Object.entries({...advanced,query:search,pool}).filter(([key])=>key!=='created_after'))}
   onApply={f=>{const {query:term='',pool:scope='all',...rest}=f;Q(term);S(term);P(scope);ADV(rest);G(0)}}/>}
 <div className={'orgPoolLayout '+(cardOpen?'historyMode':panel==='import'?'importMode':panel?'withInspector':'')}><div className="orgTablePanel" hidden={cardOpen}>
   <CandidatePoolToolbar lang={lang} total={rowsAreCurrent?count:null} page={page} size={pageSize} display={display} sort={sort} hasJobRole={hasJobRole} selectedPeriod={sourcePeriod}
     onSize={size=>{setPageSize(size);G(0)}} onDisplay={setDisplay}
     onSort={value=>{SORT(value);G(0)}} onDate={applyDate}/>
   {actionMessage&&<p role="status">{actionMessage}</p>}
   {canArchive&&rowsAreCurrent&&rows.length>0&&<div className={display==='compact'?'candidateBulkActions candidateBulkActionsCompact':'candidateBulkActions'} aria-label={t('פעולות מרובות במועמדים','Bulk candidate actions')}>
     <label className={display==='compact'?'candidateSelectAllMobile':undefined}>{selectAllBox()}{selectAllLabel}</label>
     {(picked.length>1||dragSelecting)&&<div className="candidateBulkSelection" data-drag-placeholder={picked.length<2||undefined}>
       <strong role="status">{t('נבחרו','Selected')} {picked.length}</strong>
       <button type="button" disabled={archiveBusy} onClick={()=>choose(rows,false)}>{t('ניקוי בחירה','Clear selection')}</button>
       <button type="button" className="candidateDeleteButton" disabled={archiveBusy} onClick={()=>beginArchive(picked)}>{t('מחיקת נבחרים','Delete selected')}</button>
     </div>}
   </div>}
   {!cardOpen&&poolAction&&<PoolActionForm key={poolAction.type+poolAction.candidate.id} action={poolAction.type}
     candidate={poolAction.candidate} org={org.id} user={userId} lang={lang} jobs={jobs} people={members}
     onCancel={()=>setPoolAction(null)} onDone={label=>{setActionMessage(label);setPoolAction(null)}}/>}
   <div className={display==='detailed'?'candidatePoolDetailed':'candidatePoolDetailed candidatePoolSearchMobile'}>
     {rowsAreCurrent&&rows.map((candidate,index)=><CandidatePoolDetail key={candidate.id} candidate={candidate} lang={lang} filters={advanced} compact={display==='compact'} onOpen={()=>openCard(candidate)}>
       {canArchive&&<label className="candidateMobileSelect">{selectionBox(candidate,index)}{t('בחירה','Select')}</label>}
       {rowActions(candidate)}
     </CandidatePoolDetail>)}
   </div>
   <div className="orgTableScroll candidatePoolSearchTable" hidden={display==='detailed'} ref={tableScroll}>
     <table><thead><tr>{canArchive&&<th scope="col"><label className="candidateSelectHeading">{selectAllBox()}{t('בחירה','Select')}</label></th>}
     {tableColumns.map(key=>{
       const sortKey=key==='role'?'headline':key;
       const active=sort.key===sortKey;
       const label=key==='role'?t('תפקיד','Role'):candidateColumns.find(c=>c[0]===key)![he?1:2];
       return <th key={key} scope="col" aria-sort={active?(sort.direction==='asc'?'ascending':'descending'):'none'}>
         <button type="button" className="candidateSortButton" onClick={()=>{
           const direction=active?(sort.direction==='asc'?'desc':'asc'):sortKey==='created_at'?defaultCandidatePoolSort.direction:'asc';
           SORT({key:sortKey,direction});
           G(0);
         }}>{label}{key==='role'&&active&&<span aria-hidden="true">{sort.direction==='asc'?' ↑':' ↓'}</span>}</button>
       </th>;
     })}<th scope="col">{t('פעולות','Actions')}</th></tr></thead><tbody>
       {rowsAreCurrent&&rows.map((candidate,index)=>{
         const role=candidate.headline?.trim();
         return <tr key={candidate.id} data-picked={isPicked(candidate)||undefined}>
         {canArchive&&<td>{selectionBox(candidate,index)}</td>}
         {tableColumns.map(key=><td key={key}>{key==='name'?<>
           <button className="candidateNameButton" onClick={()=>openCard(candidate)}><UiIcon name="person"/><b dir="auto">{candidate.full_name}</b></button>
           <CandidateMatch candidate={candidate} filters={advanced}/>
         </>:key==='phone'?<bdi className="candidatePoolPhone">{candidate.phone||'—'}</bdi>:key==='email'?<bdi className="candidatePoolEmail" title={candidate.email||undefined}>{candidate.email||'—'}</bdi>:
         key==='created_at'||key==='updated_at'?(candidate[key]?<time dateTime={candidate[key]}>{new Date(candidate[key]!).toLocaleDateString(he?'he-IL':'en-US')}</time>:'—'):
         role?<button type="button" className="candidatePoolRole" title={role}
           aria-label={t('סינון לפי תפקיד','Filter by role')+' '+role} onClick={()=>filterByRole(role)}><bdi>{role}</bdi></button>:'—'}</td>)}
         <td>{rowActions(candidate)}</td>
       </tr>})}
     </tbody></table>
   </div>
   {(loading||(!error&&!rowsAreCurrent))&&<p role="status">{t('טוען…','Loading…')}</p>}
   {!loading&&rowsAreCurrent&&!rows.length&&<div className="orgEmpty"><UiIcon name="team" size={32}/>
     <h2>{search||pool!=='all'||Object.values(advanced).some(Boolean)?t('אין מועמדים התואמים לסינון','No candidates match these filters'):t('אין מועמדים זמינים לחיפוש','No candidates available for search')}</h2>
     <p>{t('תוצאות החיפוש מוצגות לפי ההרשאות שלך במרחב העבודה.','Search results follow your workspace permissions.')}</p>
   </div>}
   <div className="orgPagination"><button disabled={page===0||loading||!rowsAreCurrent} onClick={()=>G(page-1)}>{t('הקודם','Previous')}</button>
     <span>{page+1} / {Math.max(1,Math.ceil((count??0)/pageSize))}</span>
     <button disabled={loading||!rowsAreCurrent||(page+1)*pageSize>=(count??0)} onClick={()=>G(page+1)}>{t('הבא','Next')}</button>
   </div>
 </div>
 {(selected||panel)&&<aside className={'candidateInspector '+(cardOpen?'historyInspector':'')} aria-label={t('כרטיס מועמד ופעולות','Candidate details and actions')}><button className="inspectorClose" onClick={()=>{X(null);F('')}}>{t('סגירה','Close')} ×</button>
 {selected&&<><div className="candidateCardHeader"><CandidateHistoryIdentity key={selected.id} profile={cardProfile} coordinator={coordinator} name={selected.full_name} lang={lang}/>{canArchive&&<button type="button" className="candidateDeleteButton" onClick={()=>beginArchive([selected])}>{t('מחיקת מועמד','Delete candidate')}</button>}{tab==='history'?<div className="candidateCardActions" ref={setNoteActionTarget}/>:tab!=='process'&&cap.can('candidates.write')&&<div className="candidateCardActions"><button className="gradientButton" onClick={()=>{setOpenAssignment(true);T('process')}}>{t('שיוך למשרה','Assign to job')}</button></div>}</div><div className="orgViewTabs">{[['overview',t('סקירה','Overview')],['professional',t('פרטים ופרופיל','Details & profile')],['correspondence',t('התכתבויות','Correspondence')],['documents',t('מסמכים','Documents')],['history',t('היסטוריה ופעילות','History & activity')],['process',t('תהליך גיוס','Recruitment')]].map(([key,label])=><button key={key} aria-pressed={tab===key} onClick={()=>{setOpenAssignment(false);T(key)}}>{label}</button>)}</div>{cardOpen&&actionMessage&&<p role="status">{actionMessage}</p>}{cardOpen&&poolAction&&<PoolActionForm key={poolAction.type+poolAction.candidate.id} action={poolAction.type} candidate={poolAction.candidate} org={org.id} user={userId} lang={lang} jobs={jobs} people={members} onCancel={()=>setPoolAction(null)} onDone={label=>{setActionMessage(label);setPoolAction(null);setCardRevision(value=>value+1)}}/>}{tab==='overview'&&selectedCanEdit&&<div className="candidateOverviewShortcuts"><button type="button" onClick={()=>showAction('note',selected)}>{t('תיעוד שיחה או הערה','Log a call or note')}</button><details><summary>{t('מעקב במשרה','Follow up on a job')}</summary><CandidateNextAction org={org.id} candidate={selected.id} jobs={jobs} lang={lang} onOpen={onPipeline} allowEdit onSaved={()=>setCardRevision(value=>value+1)}/></details></div>}<div className="retainedWorkspaceView" hidden={tab!=='overview'}><CandidateOverview key={org.id+':'+userId+':'+selected.id} revision={cardRevision} org={org.id} candidate={selected} profile={cardProfile} lang={lang} onDocuments={()=>T('documents')} onHistory={()=>T('history')} onOpen={onPipeline}/></div>{tab==='professional'&&<><CandidateNextAction key={'next-action:'+selected.id} org={org.id} candidate={selected.id} jobs={jobs} lang={lang} onOpen={onPipeline}/><dl><dt>{t('דוא״ל','Email')}</dt><dd><bdi>{selected.email}</bdi></dd><dt>{t('טלפון','Phone')}</dt><dd><bdi>{selected.phone||t('לא הוזן','Not provided')}</bdi></dd><dt>{t('נוסף למאגר','Added to pool')}</dt><dd>{new Date(selected.created_at).toLocaleDateString(he?'he-IL':'en-US')}</dd></dl>{selectedCanEdit&&<CandidateEditor key={'editor:'+selected.id} candidate={selected} agency={org.kind==='agency'} lang={lang} onSaved={refreshCard}/>}<details><summary>{t('ניהול אחריות למועמד','Candidate ownership')}</summary>{cap.can('candidates.all')?<CandidateTransfer org={org.id} candidate={selected.id} owner={selected.owner_id} lang={lang} onSaved={refreshCard}/>:<p>{t('נדרשת הרשאה לניהול אחריות.','Ownership management permission required.')}</p>}</details><CandidateProfessional key={selected.id} id={selected.id} org={org.id} lang={lang} canEdit={selectedCanEdit} canRenameStatus={cap.can('organization.manage')} onSaved={refreshCard}/></>}{tab==='history'&&<CandidateActivity key={org.id+':'+selected.id} candidate={selected.id} org={org.id} lang={lang} noteActionTarget={noteActionTarget} onDocuments={()=>T('documents')}/>}{tab==='correspondence'&&<CandidateCorrespondence key={selected.id} candidate={selected.id} lang={lang} onPipeline={()=>onPipeline()}/ >}{tab==='documents'&&<CandidateDocuments initiallyOpen org={org.id} candidate={selected.id} identity={selected} userId={userId} lang={lang} onFilled={refreshCard}/ >}{tab==='process'&&<>{cap.can('candidates.write')&&<CandidateJobAssignment key={selected.id} orgId={org.id} userId={userId} candidateId={selected.id} jobs={jobs} agency={org.kind==='agency'} lang={lang} onOpen={onPipeline} initiallyOpen={openAssignment}/>}<button onClick={()=>onPipeline()}>{t('פתיחת סביבת הגיוס','Open recruitment workspace')}</button></>}</>}
 {panel==='import'&&cap.can('candidates.write')&&<OrganizationMigration key={org.id+':'+userId} org={org} userId={userId} lang={lang} onSaved={()=>void load()}/>}
 {panel==='new'&&<form onSubmit={async e=>{e.preventDefault();B(true);E('');const f=new FormData(e.currentTarget);const id=crypto.randomUUID();const r=await db!.from('candidates').insert({id,organization_id:org.id,owner_id:userId,full_name:String(f.get('name')).trim(),email:String(f.get('email')).trim(),phone:String(f.get('phone')).trim(),visibility:String(f.get('pool'))});B(false);if(r.error)E(r.error.code==='23505'?t('המועמד כבר קיים בארגון. ניתן לבקש גישה.','Candidate exists in this organization. You can request access.'):t('הוספת המועמד נכשלה. בדוק פרטים והרשאה.','Unable to add candidate. Check fields and permission.'));else{F('');const card=await db!.rpc('read_organization_candidate',{candidate:id});await load();if(card.error||!card.data){E(t('המועמד נשמר. לא ניתן לפתוח את הכרטיס.','Candidate saved. The card could not be opened.'));return;}X(card.data);T('overview')}}}><h2>{t('הוספת מועמד','Add candidate')}</h2><label>{t('שם מלא','Full name')}<input name="name" required maxLength={160}/></label><label>{t('דוא״ל','Email')}<input type="email" name="email" maxLength={254}/></label><label>{t('טלפון','Phone')}<input type="tel" name="phone" maxLength={40}/></label><label>{t('מאגר','Pool')}<select name="pool" defaultValue={org.kind==='agency'?'personal':'shared'}><option value="shared">{t('משותף','Shared')}</option>{org.kind==='agency'&&<option value="personal">{t('אישי','Personal')}</option>}</select></label><button className="gradientButton" disabled={busy}>{t('שמירה','Save')}</button></form>}
 </aside>}</div></>}
 {section==='duplicates'&&<><CandidateDuplicates org={org.id} lang={lang} onCompare={async p=>{PAIR(p);const records=await Promise.all([p.source,p.target].map(candidate=>db!.rpc('read_organization_candidate',{candidate})));if(records.some(record=>record.error||record.data?.organization_id!==org.id))E(t('טעינת הרשומות להשוואה נכשלה','Unable to load comparison records'));else MR(records.map(record=>record.data))}}/>{cap.can('candidates.merge')&&<details open={!!pair}><summary>{t('השוואה, מיזוג ושחזור','Compare, merge and restore')}</summary><CandidateMerge initialPair={pair} org={org.id} candidates={[...new Map([...rows,...mergeRows].map(c=>[c.id,c])).values()]} lang={lang} onSaved={()=>void load()}/></details>}</>}
 {section==='website'&&!cardOpen&&<WebsiteIntakeList key={org.id} org={org.id} lang={lang} onOpen={row=>{X(row);F('');T('overview');setOpenAssignment(false);window.scrollTo(0,0)}}/>}
 {!cardOpen&&(section==='saved'||section==='reviews')&&<CandidatePoolQueue key={section} kind={section} org={org.id} user={userId} lang={lang} jobs={jobs} onOpen={id=>void openExact(id)}/>}
 {section==='archive'&&!cardOpen&&canArchive&&<CandidateArchive key={org.id+':'+userId} org={org.id} lang={lang} onRestored={()=>void load()}/>}
 {archivePrompt&&canArchive&&<CandidateDeleteDialog candidates={archivePrompt} lang={lang} busy={archiveBusy} error={archiveError}
   onCancel={()=>setArchivePrompt(null)} onConfirm={()=>void moveToArchive()}/>}
 {section==='access'&&<AccessRequests org={org.id} lang={lang} canWrite={cap.can('candidates.write')} canManage={cap.can('candidates.all')}/ >}
 </section>
}
function AccessRequests({org,lang,canWrite,canManage}:{org:string;lang:'he'|'en';canWrite:boolean;canManage:boolean}){const t=(a:string,b:string)=>lang==='he'?a:b,[rows,R]=useState<{id:string;email:string;status:string}[]>([]),[show,S]=useState(false),[error,E]=useState('');async function load(){const r=await db!.from('access_requests').select('id,email,status').eq('organization_id',org).order('created_at',{ascending:false});if(r.error)E(t('טעינת הבקשות נכשלה','Unable to load requests'));else R(r.data??[])}useEffect(()=>{void load()},[org]);return <section className="detailPanel"><h2>{t('בקשות גישה למועמדים','Candidate access requests')}</h2>{canWrite&&<button onClick={()=>S(!show)}>{t('בקשת גישה חדשה','New access request')}</button>}{show&&<form onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget),u=await db!.auth.getUser();const r=await db!.from('access_requests').insert({organization_id:org,requester_id:u.data.user?.id,email:String(f.get('email')).trim().toLowerCase()});if(r.error)E(t('שמירת הבקשה נכשלה','Unable to save request'));else{S(false);await load()}}}><label>{t('דוא״ל מועמד','Candidate email')}<input type="email" name="email" required/></label><button>{t('שליחת בקשה','Submit request')}</button></form>}{rows.map(r=><article className="dataRow" key={r.id}><bdi>{r.email}</bdi><span>{({pending:t('ממתינה','Pending'),approved:t('אושרה','Approved'),denied:t('נדחתה','Denied')} as Record<string,string>)[r.status]}</span>{canManage&&r.status==='pending'&&[true,false].map(approve=><button key={String(approve)} onClick={async()=>{const result=await db!.rpc('resolve_access',{request_id:r.id,approve});if(result.error)E(t('ההחלטה לא נשמרה','Unable to save decision'));else await load()}}>{approve?t('אישור','Approve'):t('דחייה','Deny')}</button>)}</article>)}{!rows.length&&<p>{t('אין בקשות להצגה','No requests to display')}</p>}{error&&<p role="status">{error}</p>}</section>}
