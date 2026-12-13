'use client';
import GuestApplicationCv from './guest-application-cv';
import TestApplicationDelete from './test-application-delete';
import {compatibilityRole,useCapabilities,roleLabel} from '../lib/workspace-permissions';
import {useEffect,useRef,useState} from 'react';
import {applicationSourceLabel,mergeJobSourceRows} from '../lib/application-sources.mjs';
import RecruitmentApplicantRow,{type Followup} from './recruitment-applicant-row';
import RecruitmentTeamViews,{defaultRecruitmentColumns,recruitmentColumnLabel,type RecruitmentColumn} from './recruitment-team-views';
import {stageName,useWorkflowConfig} from './recruitment-workspace-settings';
import './recruitment-work.css';
import {rankNewApplications,sortJobApplicants} from '../lib/candidate-job-search.mjs';
import {applicantKey,nextApplicant} from '../lib/recruitment-applicant-navigation.mjs';
import type {ApplicantSort,HiringTarget,BoardListState} from '../lib/recruitment-context';import {useManualPipeline,ManualDetails,placementSource} from './manual-pipeline';import RecruitmentReport from './recruitment-report';import RecruitmentAutomation from './recruitment-automation';import {db} from '../lib/supabase';import type {Application,Job} from './models';import {statusText} from './models';import {Metric,StatusChart} from './dashboards';import Interviews from './interviews';import InternalNotes from './internal-notes';import ApplicationHistory from './application-history';
type SkillCoverage={percentage:number|null;job_skills:string[];missing_skills:string[];profile_has_skills:boolean};

function SkillFollowup({coverage,lang}:{coverage:SkillCoverage;lang:'he'|'en'}){
 const he=lang==='he';
 const questions=coverage.missing_skills.map(skill=>he?('מה הניסיון שלך ב־'+skill+'?'):('What experience do you have with '+skill+'?'));
 if(!questions.length&&coverage.percentage===null)questions.push(he?
   'אילו כישורים וניסיון יש לך במשימות המרכזיות של התפקיד?':
   'What skills and experience do you have with the main responsibilities of this role?');
 if(!questions.length)return null;
 return <section className="recruitmentSkillFollowup">
   <h3>{he?'שאלות השלמה למועמד':'Follow-up questions for the applicant'}</h3>
   {!coverage.profile_has_skills&&<p>{he?'אין מספיק מידע על כישורי המועמד.':'The applicant’s skills are not sufficiently documented.'}</p>}
   {coverage.job_skills.length<2&&<p>{he?'אין מספיק כישורים מזוהים בדרישות המשרה לחישוב אחוז התאמה.':'Too few skills were identified in the job requirements to calculate a percentage.'}</p>}
   <ul>{questions.map(question=><li key={question}>{question}</li>)}</ul>
 </section>;
}
export default function RecruitmentBoard({apps,jobs,lang,orgId,userId,role:assignedRole,onRefresh,initialJob='',compact=false,target,memory}:{apps:Application[];jobs:Job[];lang:'he'|'en';orgId:string;userId:string;role:string;onRefresh:()=>Promise<void>;initialJob?:string;compact?:boolean;target?:HiringTarget;memory?:Map<string,BoardListState>}){
 const role=compatibilityRole(assignedRole),cap=useCapabilities(orgId);const {config}=useWorkflowConfig(orgId);const [handlers,Handlers]=useState<{user_id:string;display_name:string;role:string;status:string}[]>([]);useEffect(()=>{if(orgId)void db!.rpc('team_directory',{org:orgId}).then(r=>Handlers(r.error?[]:(r.data??[]).filter((m:{status:string})=>m.status==='active')))},[orgId]);const he=lang==='he',tr=(a:string,b:string)=>he?a:b;const savedList=memory?.get(initialJob);const [stageFilter,FS]=useState(savedList?.stage??'');const [job,J]=useState(initialJob),[query,Q]=useState(savedList?.query??''),[view,V]=useState(savedList?.view??(compact?'list':'board')),[selected,S]=useState<Application|null>(null),[profiles,P]=useState<Record<string,{full_name:string;headline:string;phone:string}>>({}),[busy,B]=useState(false),[error,E]=useState(''),[tasks,T]=useState<{id:string;title:string;due_date:string|null;done:boolean;assigned_to:string|null}[]>([]);const canEdit=['owner','admin','recruiter'].includes(role);const stages=['submitted','reviewing','interview','offer','hired'];const manual=useManualPipeline(orgId,userId,lang);const [adding,Adding]=useState(false);const sourceRows=mergeJobSourceRows(apps,manual.records,manual.sourceMatches) as {applications:Application[];placements:typeof manual.records;linkedPlacements:Map<string,string>};const combined:Application[]=[...sourceRows.applications,...sourceRows.placements.map(r=>({id:r.id,candidate_id:r.candidate_id,status:r.status,cover_letter:r.notes,created_at:r.created_at,manual:true,source:r.board_sources?.length?placementSource(r,lang):r.source,board_sources:r.board_sources,job:r.job?{...r.job,type:'unspecified',description:'',organization:null}:null}))];const displayProfiles={...profiles,...Object.fromEntries(manual.records.map(r=>['manual:'+r.candidate_id,{full_name:r.candidate?.full_name??'',phone:'',headline:''}]))};
 async function refreshTasks(){if(!orgId){T([]);return}const r=await db!.from('recruitment_tasks').select('id,title,due_date,done,assigned_to').eq('organization_id',orgId).order('created_at',{ascending:false});if(r.error)E(tr('טעינת המשימות נכשלה','Unable to load tasks'));else T(r.data??[])}
 useEffect(()=>{void refreshTasks()},[orgId]);useEffect(()=>{const ids=[...new Set(apps.flatMap(a=>a.candidate_id?[a.candidate_id]:[]))];if(!ids.length){P({});return}void db!.from('candidate_profiles').select('user_id,full_name,headline,phone').in('user_id',ids).then(r=>{if(r.error)E(tr('טעינת פרטי המועמדים נכשלה','Unable to load candidate details'));else P(Object.fromEntries((r.data??[]).map(p=>[p.user_id,p])))})},[apps]);
 useEffect(()=>{if(selected?.candidate_id&&!selected.manual&&canEdit)void db!.rpc('record_profile_view',{application:selected.id})},[selected?.id,canEdit]);
 useEffect(()=>{if(!selected)return;const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')S(null)};document.addEventListener('keydown',escape);return()=>document.removeEventListener('keydown',escape)},[selected?.id]);
 const handledTarget=useRef<HiringTarget|undefined>(undefined);
 const pairedTarget=target?.recordId&&!target.manual?sourceRows.linkedPlacements.get(target.recordId):undefined;
 const targetRecord=target?.recordId?combined.find(row=>row.id===(pairedTarget??target.recordId)&&Boolean(row.manual)===(pairedTarget?true:Boolean(target.manual))):undefined;
 useEffect(()=>{if(target&&targetRecord&&handledTarget.current!==target){handledTarget.current=target;openApplicant(targetRecord)}},[target,targetRecord]);
 const [sortOrder,setSortOrder]=useState<ApplicantSort>(savedList?.sortOrder??(savedList?.rankByMatch?'match':savedList||!compact?'newest':'match'));
 const rankByMatch=sortOrder==='match';
 const [columns,setColumns]=useState<RecruitmentColumn[]>(savedList?.columns??defaultRecruitmentColumns);
 useEffect(()=>{memory?.set(initialJob,{query,stage:stageFilter,view,rankByMatch,sortOrder,columns})},[memory,initialJob,query,stageFilter,view,rankByMatch,sortOrder,columns]);
 const legacyIds=compact?'':apps.filter(app=>app.status==='submitted').map(app=>app.id).join(',');
 const jobApplicants=compact&&cap.can('candidates.write')?combined.filter(app=>app.job?.id===initialJob).map(applicantKey).join(','):'';
 const currentJob=jobs.find(item=>item.id===initialJob);
 const criteria=currentJob?.requirements?.trim()||currentJob?.description||'';
 const scope=JSON.stringify([orgId,userId,initialJob,criteria,jobApplicants]);
 const [coverageResult,setCoverageResult]=useState<{key:string;data:Record<string,SkillCoverage>|null}>();
 const coverage=jobApplicants&&coverageResult?.key===scope?coverageResult.data:undefined;
 const [matches,setMatches]=useState<{key:string;scores:Record<string,number>|null}>();
 const matchState=compact
   ? !jobApplicants||coverage?'ready':coverage===null?'error':'loading'
   : !legacyIds?'ready':matches?.key!==legacyIds?'loading':matches.scores?'ready':'error';
 const matchScores=matches?.key===legacyIds?matches.scores??{}:{};
 useEffect(()=>{
   if(!rankByMatch||!db||!legacyIds)return;
   const ids=legacyIds.split(',');
   const abort=new AbortController();
   setMatches(undefined);
   const batches=Array.from({length:Math.ceil(ids.length/100)},(_,index)=>ids.slice(index*100,index*100+100));
   void Promise.all(batches.map(application_ids=>db!.rpc('new_application_skill_matches',{application_ids}).abortSignal(abort.signal))).then(results=>{
     if(abort.signal.aborted)return;
     const scores=results.some(result=>result.error)?null:Object.fromEntries(results.flatMap(result=>(result.data??[]).map((row:{application_id:string;percentage:number})=>[row.application_id,row.percentage])));
     setMatches({key:legacyIds,scores});
   },()=>{if(!abort.signal.aborted)setMatches({key:legacyIds,scores:null});});
   return()=>abort.abort();
 },[rankByMatch,legacyIds,orgId,userId]);
 useEffect(()=>{
   if(!db||!initialJob||!jobApplicants)return;
   const abort=new AbortController();
   const keys=jobApplicants.split(',');
   const batches=Array.from({length:Math.ceil(keys.length/100)},(_,index)=>keys.slice(index*100,index*100+100));
   void Promise.all(batches.map(batch=>{
     const application_ids=batch.filter(key=>key.startsWith('application:')).map(key=>key.slice('application:'.length));
     const placement_ids=batch.filter(key=>key.startsWith('placement:')).map(key=>key.slice('placement:'.length));
     return db!.rpc('job_applicant_skill_coverage',{job:initialJob,application_ids,placement_ids}).abortSignal(abort.signal);
   })).then(results=>{
     if(abort.signal.aborted)return;
     const data=results.some(result=>result.error)?null:Object.fromEntries(results.flatMap(result=>
       (result.data??[]).map((row:SkillCoverage&{record_id:string;manual:boolean})=>[applicantKey({id:row.record_id,manual:row.manual}),row])));
     setCoverageResult({key:scope,data});
   },()=>{if(!abort.signal.aborted)setCoverageResult({key:scope,data:null});});
   return()=>abort.abort();
 },[initialJob,jobApplicants,scope]);
 const [followups,setFollowups]=useState<Followup[]>([]);
 async function loadFollowups(signal?:AbortSignal) {
   if(!db||!compact||!initialJob)return;
   const request=db.rpc('recruitment_job_followups',{job:initialJob});
   const result=await (signal?request.abortSignal(signal):request);
   if(signal?.aborted)return;
   if(result.error){E(tr('פרטי המעקב לא נטענו','Follow-up details could not be loaded'));}
   else setFollowups(result.data??[]);
 }
 useEffect(()=>{const abort=new AbortController();void loadFollowups(abort.signal);return()=>abort.abort();},[compact,initialJob,orgId]);
 const followupByRecord=new Map(followups.map(item=>[(item.manual?'manual:':'')+item.record_id,item]));
 const labelFor=(status:string)=>stageName(status,lang,config);
 const visibleRows=combined.filter(a=>(!stageFilter||a.status===stageFilter)&&(!job||a.job?.id===job)&&(displayProfiles[(a.manual?'manual:':'')+a.candidate_id]?.full_name??a.guest_email??a.candidate_id??'').toLowerCase().includes(query.toLowerCase()));
 const filtered=compact?sortJobApplicants(visibleRows,sortOrder,coverage??{}):
   rankByMatch&&matchState==='ready'?rankNewApplications(visibleRows,matchScores) as Application[]:visibleRows;
 const pairedSelection=selected&&!selected.manual?sourceRows.linkedPlacements.get(selected.id):undefined;
 const active=selected?combined.find(row=>pairedSelection?row.manual&&row.id===pairedSelection:applicantKey(row)===applicantKey(selected)):undefined;
 const activeKey=active?applicantKey(active):'';
 const stageOrder=[...stages,'rejected','withdrawn'];
 const orderedRows=view==='board'?stageOrder.flatMap(stage=>filtered.filter(row=>row.status===stage)):filtered;
 const [visited,setVisited]=useState<Set<string>>(()=>new Set());
 const [beforeMove,setBeforeMove]=useState<{key:string;remaining:string[]}>();
 const drawerTitle=useRef<HTMLHeadingElement>(null);
 const rankPending=rankByMatch&&matchState==='loading';
 const next=activeKey&&!rankPending?nextApplicant(orderedRows,activeKey,visited,beforeMove?.key===activeKey?beforeMove.remaining:undefined):undefined;
 useEffect(()=>{if(compact&&activeKey)drawerTitle.current?.focus();},[compact,activeKey]);

 function openApplicant(row:Application) {
   setVisited(new Set());
   setBeforeMove(undefined);
   S(row);
 }
 function openNextApplicant() {
   if(!next||busy)return;
   setVisited(previous=>new Set([...previous,activeKey]));
   setBeforeMove(undefined);
   S(next);
 }
 async function move(a:Application,status:string):Promise<'saved'|'required'|'error'> {
   const scoped=orgId?cap.can('candidates.write'):canEdit;
   if(!db||!scoped||a.status==='withdrawn'||status===a.status)return 'error';
   const previousCursor=beforeMove;
   const currentIndex=orderedRows.findIndex(row=>applicantKey(row)===activeKey);
   if(compact&&activeKey===applicantKey(a)&&currentIndex>=0&&beforeMove?.key!==activeKey){
     setBeforeMove({key:activeKey,remaining:orderedRows.slice(currentIndex+1).map(applicantKey)});
   }
   B(true);E('');
   try{
     const table=a.manual?'candidate_placements':'applications';
     const result=await db.from(table).update({status}).eq('id',a.id).eq('status',a.status).select('id').maybeSingle();
     if(result.error?.message.includes('RECRUITMENT_STAGE_FIELDS_REQUIRED')){setBeforeMove(previousCursor);return 'required';}
     if(result.error||!result.data)throw result.error;
     try {await (a.manual?manual.reload():onRefresh());}
     catch {E(tr('השלב עודכן. רעננו את הרשימה כדי לראות אותו.','Stage updated. Reload the list to see the change.'));}
     return 'saved';
   }catch{setBeforeMove(previousCursor);E(tr('שינוי השלב נכשל. רעננו את הרשימה ונסו שוב.','Unable to change stage. Refresh the list and retry.'));return 'error';}
   finally{B(false);}
 }
 async function moveFromCard(a:Application,status:string){
   if(await move(a,status)==='required'){
     E(tr('כדי לעבור שלב, בחרו את השלב בשורת המועמד ומלאו את השדות הנדרשים.','To move stages, select the stage in the applicant row and complete the required fields.'));
     V('list');
     S(null);
   }
 }
 function skillBadge(application:Application){
   const entry=coverage?.[applicantKey(application)];
   if(compact?!entry:!rankByMatch||matchState!=='ready'||application.manual||application.status!=='submitted')return null;
   const percentage=compact?entry?.percentage:matchScores[application.id];
   return <small className="badge">{percentage==null?tr('אין מספיק מידע','Insufficient information'):tr('התאמת כישורים ','Skill match ')+percentage+'%'}</small>;
 }
 return <section className={compact?"recruitment jobContextCompact":"recruitment"}><div className="sectionHead"><div><span className="eyebrow">{he?'מרחב הגיוס':'RECRUITMENT WORKSPACE'}</span><h1>{tr('תהליך הגיוס','Hiring pipeline')}</h1></div><select aria-label={tr('בחירת משרה','Choose job')} value={job} onChange={e=>J(e.target.value)}><option value="">{tr('כל המשרות','All positions')}</option>{jobs.map(j=><option key={j.id} value={j.id}>{j.title}</option>)}</select></div>{(error||manual.error)&&<p className="message" role="status">{error||manual.error}</p>}<div className="metricsGrid"><Metric label={tr('מועמדויות','Applications')} value={filtered.length}/><Metric label={tr('בשלב ראיון','Interview stage')} value={filtered.filter(a=>a.status==='interview').length}/><Metric label={tr('בשלב הצעה','Offer stage')} value={filtered.filter(a=>a.status==='offer').length}/><Metric label={tr('התקבלו','Hired')} value={filtered.filter(a=>a.status==='hired').length}/></div>{canEdit&&orgId&&<button className="gradientButton" onClick={()=>Adding(!adding)}>{tr('הוספת מועמד מהמאגר','Add database candidate')} +</button>}{adding&&<form className="detailPanel placementForm" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);if(await manual.add(String(f.get('candidate')),String(f.get('job')),String(f.get('source')).trim()||'manual'))Adding(false)}}><label>{tr('חיפוש מועמד בכל המאגר — שם, טלפון או דוא״ל','Search entire pool — name, phone or email')}<input value={manual.candidateQuery} onChange={e=>manual.setCandidateQuery(e.target.value)}/></label><p>{tr('מוצגות עד 25 התאמות. החיפוש מתבצע בכל המאגר המורשה.','Up to 25 matches. Search covers the entire authorized pool.')}</p><label>{tr('מועמד נגיש מהמאגר','Accessible database candidate')}<select name="candidate" required><option value="">—</option>{manual.candidates.map(c=><option key={c.id} value={c.id}>{c.full_name} · {c.email}</option>)}</select></label><label>{tr('משרה פתוחה','Open position')}<select name="job" required defaultValue={initialJob}><option value="">—</option>{jobs.filter(j=>(j as Job&{status?:string}).status!=='closed').map(j=><option key={j.id} value={j.id}>{j.title}</option>)}</select></label><label>{tr('מקור המועמד','Candidate source')}<input name="source" maxLength={120} placeholder={tr('למשל: הפניה, אתר החברה','For example: referral, company website')}/></label><button disabled={manual.busy||!manual.candidates.length}>{tr('שיוך לתהליך','Add to pipeline')}</button>{!manual.candidates.length&&<p>{tr('לא נמצאו מועמדים בחיפוש. שנה את החיפוש או הוסף מועמד למאגר.','No matches. Change your search or add a candidate.')}</p>}</form>}<div className="catalogToolbar"><input aria-label={tr('חיפוש מועמד בתהליך','Search applicants')} placeholder={tr('חיפוש מועמד בתהליך','Search applicants')} value={query} onChange={e=>Q(e.target.value)}/><button aria-pressed={view==='board'} onClick={()=>V('board')}>{tr('לוח גיוס','Board')} ▦</button><button aria-pressed={view==='list'} onClick={()=>V('list')}>{tr('רשימה','List')} ☰</button></div>
 {compact&&<div className="orgStageFilters">{[['',tr('הכול','All')],...Object.keys(statusText).map(key=>[key,labelFor(key)])].map(([key,label])=><button key={key} aria-pressed={stageFilter===key} onClick={()=>FS(key)}>{label}</button>)}</div>}
 {compact&&view==='list'&&orgId&&<RecruitmentTeamViews key={orgId} org={orgId} lang={lang} canManage={cap.can('team.configure')}
   value={{columns,stage:stageFilter,sortOrder}} onColumns={setColumns} onApply={settings=>{
     setColumns(settings.columns);
     FS(settings.stage);
     setSortOrder(settings.sortOrder);
     Q('');
   }}/>}
 {compact?<label className="recruitmentMatchSort">
   <span>{tr('מיון מועמדויות','Sort applicants')}</span>
   <select value={sortOrder} onChange={event=>{setSortOrder(event.target.value as ApplicantSort);setVisited(new Set());setBeforeMove(undefined)}}>
     <option value="match">{tr('לפי אחוז התאמה','By match percentage')}</option>
     <option value="newest">{tr('מהחדש לישן','Newest first')}</option>
     <option value="oldest">{tr('מהישן לחדש','Oldest first')}</option>
   </select>
 </label>:<label className="recruitmentMatchSort">
   <input type="checkbox" checked={rankByMatch} onChange={event=>setSortOrder(event.target.checked?'match':'newest')}/>
   <span>{tr('מיון הגשות חדשות לפי התאמת כישורים','Sort new applications by skill coverage')}</span>
 </label>}
 {(compact?!!jobApplicants:rankByMatch)&&<p className="muted" role="status">{matchState==='loading'?tr('מחשב התאמה…','Calculating coverage…'):matchState==='error'?tr('לא ניתן לחשב התאמה כרגע','Skill coverage is currently unavailable'):tr('האחוז מבוסס על כישורים מזוהים. שאלות השלמה מופיעות בכרטיס המועמד כשחסר מידע.','The percentage is based on recognized skills. Open the applicant card for follow-up questions when information is missing.')}</p>}
 {view==='board'?<div className="kanban">{stageOrder.map((stage,i)=><section className={'kanbanColumn stage'+i} key={stage} onDragOver={e=>{if(canEdit)e.preventDefault()}} onDrop={e=>{e.preventDefault();const a=combined.find(a=>a.id===e.dataTransfer.getData('text/plain'));if(a)void moveFromCard(a,stage)}}><h3>{labelFor(stage)} <span>{filtered.filter(a=>a.status===stage).length}</span></h3>{filtered.filter(a=>a.status===stage).map(a=><button className="applicantCard" key={a.id} draggable={canEdit&&a.status!=='withdrawn'&&!busy} onDragStart={e=>e.dataTransfer.setData('text/plain',a.id)} onClick={()=>openApplicant(a)}><span className="initialAvatar">{displayProfiles[(a.manual?'manual:':'')+a.candidate_id]?.full_name.slice(0,1)||'◇'}</span><b>{displayProfiles[(a.manual?'manual:':'')+a.candidate_id]?.full_name||a.guest_email||tr('פרופיל טרם הושלם','Profile not completed')}</b><small dir="auto">{displayProfiles[(a.manual?'manual:':'')+a.candidate_id]?.headline||a.job?.title}</small>{skillBadge(a)}<small>{new Date(a.created_at).toLocaleDateString(he?'he-IL':'en-US')}</small></button>)}{!filtered.some(a=>a.status===stage)&&<p className="kanbanEmpty">{tr('אין מועמדים בשלב זה','No applicants in this stage')}</p>}</section>)}</div>:<div className="orgTablePanel"><div className="orgTableScroll">{compact?<table className="recruitmentApplicantTable">
   <thead><tr>{columns.map(column=><th key={column} scope="col">{recruitmentColumnLabel(column,lang)}</th>)}</tr></thead>
   <tbody>{filtered.map(a=>{
     const key=(a.manual?'manual:':'')+a.id;
     const name=displayProfiles[(a.manual?'manual:':'')+a.candidate_id]?.full_name||a.guest_email||tr('פרופיל טרם הושלם','Profile not completed');
     const source=a.manual?(a.source==='manual'?tr('מאגר הארגון','Organization pool'):a.source??''):(a.source_code?applicationSourceLabel(a.source_code,lang):tr('הגשה באתר','Website application'));
     const extra=skillBadge(a);
     return <RecruitmentApplicantRow key={key} application={a} name={name} source={source} lang={lang} columns={columns}
       config={config} followup={followupByRecord.get(key)} handlers={handlers} canEdit={cap.can('candidates.write')}
       canAssign={cap.can('candidates.all')||cap.can('candidates.team')} extra={extra}
       onOpen={()=>openApplicant(a)} onMove={stage=>move(a,stage)} onSaved={async()=>{await Promise.all([loadFollowups(),a.manual?manual.reload():onRefresh()]);}}/>;
   })}</tbody>
 </table>:<table><thead><tr><th>{tr('מועמד','Applicant')}</th><th>{tr('שלב בתהליך','Stage')}</th><th>{tr('מקור הגשה','Submission source')}</th><th>{tr('פעולה','Action')}</th></tr></thead><tbody>{filtered.map(a=><tr key={a.id}><td><b>{displayProfiles[(a.manual?'manual:':'')+a.candidate_id]?.full_name||a.guest_email||tr('פרופיל טרם הושלם','Profile not completed')}</b></td><td><span className="badge">{labelFor(a.status)}</span></td><td>{a.manual?(a.source==='manual'?tr('מאגר הארגון','Organization pool'):a.source):(a.source_code?applicationSourceLabel(a.source_code,lang):tr('הגשה באתר','Website application'))}</td><td>{skillBadge(a)}<button onClick={()=>openApplicant(a)}>{tr('פתיחת כרטיס','Open applicant')}</button></td></tr>)}</tbody></table>}</div>{!filtered.length&&<div className="orgEmpty"><h2>{tr('אין מועמדויות להצגה','No applications to display')}</h2><p>{tr('מועמדויות ושיוכים למשרה יופיעו כאן בהתאם להרשאות שלך.','Applications and job assignments will appear here according to your access.')}</p></div>}</div>}

 <div className="dashboardGrid"><section className="detailPanel"><h2>{tr('התפלגות השלבים הנוכחית','Current stage distribution')}</h2><StatusChart apps={filtered} lang={lang}/></section><section className="detailPanel"><h2>{tr('הגשות לפי חודש','Applications by month')}</h2>{Array.from({length:6},(_,i)=>{const date=new Date();date.setMonth(date.getMonth()-5+i);const count=filtered.filter(a=>new Date(a.created_at).getFullYear()===date.getFullYear()&&new Date(a.created_at).getMonth()===date.getMonth()).length;return <div className="monthBar" key={i}><span>{date.toLocaleDateString(he?'he-IL':'en-US',{month:'short',year:'numeric'})}</span><progress max={Math.max(1,filtered.length)} value={count}/><b>{count}</b></div>})}</section><section className="detailPanel"><h2>{tr('משימות הארגון','Organization tasks')}</h2>{tasks.map(t=><div className="taskRow" key={t.id}><input type="checkbox" checked={t.done} disabled={!canEdit||busy} onChange={async e=>{B(true);const r=await db!.from('recruitment_tasks').update({done:e.target.checked}).eq('id',t.id);B(false);if(r.error)E(tr('עדכון משימה נכשל','Unable to update task'));else await refreshTasks()}}/><span>{t.title}<small>{t.due_date}</small></span>{(cap.can('candidates.all')||cap.can('candidates.team'))&&<label>{tr('אחראי למשימה','Assigned to')}<select value={t.assigned_to??''} disabled={busy} onChange={async e=>{B(true);const r=await db!.rpc('assign_task',{task:t.id,assignee:e.target.value});B(false);if(r.error)E(tr('שיוך המשימה נכשל','Task assignment failed'));else await refreshTasks()}}><option value="" disabled>{tr('טרם שויך','Unassigned')}</option>{handlers.map(h=><option key={h.user_id} value={h.user_id}>{h.display_name}</option>)}</select></label>}</div>)}{!tasks.length&&<p className="muted">{tr('אין משימות פתוחות','No tasks yet')}</p>}{canEdit&&orgId&&<form onSubmit={async e=>{e.preventDefault();const f=e.currentTarget,data=new FormData(f);B(true);const r=await db!.from('recruitment_tasks').insert({organization_id:orgId,created_by:userId,title:String(data.get('title')).trim(),due_date:data.get('due')||null});B(false);if(r.error)E(tr('שמירת משימה נכשלה','Unable to save task'));else{f.reset();await refreshTasks()}}}><label>{tr('משימה חדשה','New task')}<input name="title" required maxLength={240}/></label><label>{tr('מועד יעד','Due date')}<input name="due" type="date"/></label><button disabled={busy}>{tr('הוספת משימה','Add task')} +</button></form>}</section></div>
 {!compact&&<><RecruitmentReport rows={filtered} lang={lang}/><RecruitmentAutomation org={orgId} role={role} lang={lang}/></>}
 {active&&<div className="candidateDrawerOverlay" onClick={()=>S(null)}><section key={activeKey} className="candidateDrawer" role="dialog" aria-modal="true" aria-label={tr('תיק מועמד','Applicant details')} onClick={e=>e.stopPropagation()}><button className="close" autoFocus={!compact} aria-label={tr('סגירה','Close')} onClick={()=>S(null)}>×</button><span className="initialAvatar large">{displayProfiles[(active.manual?'manual:':'')+active.candidate_id]?.full_name.slice(0,1)||'◇'}</span><h2 ref={drawerTitle} tabIndex={compact?-1:undefined}>{displayProfiles[(active.manual?'manual:':'')+active.candidate_id]?.full_name||active.guest_email||tr('פרופיל טרם הושלם','Profile not completed')}</h2>
 {compact&&<div className="recruitmentDrawerNavigation">
   <button type="button" className="outlineButton" disabled={busy||!next} onClick={openNextApplicant}>{tr('למועמד הבא','Next applicant')}</button>
   {rankPending&&<small role="status">{tr('מחשב את סדר ההתאמה…','Calculating skill order…')}</small>}
   {!rankPending&&!next&&!busy&&<small className="muted">{tr('אין מועמד נוסף בתוצאות האלה','No further applicant in these results')}</small>}
 </div>}<p>{displayProfiles[(active.manual?'manual:':'')+active.candidate_id]?.headline}</p><p dir="auto">{active.job?.title}</p><span className="badge">{labelFor(active.status)}</span>{!active.manual&&orgId&&(cap.can('candidates.all')||cap.can('candidates.team'))&&<label>{tr('רכז מטפל','Assigned coordinator')}<select aria-label={tr('רכז מטפל','Assigned coordinator')} value={active.handler_id??''} disabled={busy} onChange={async e=>{B(true);const r=await db!.rpc('assign_application',{application:active.id,handler:e.target.value});B(false);if(r.error)E(tr('שיוך המטפל נכשל','Unable to assign handler'));else await onRefresh()}}><option value="" disabled>{tr('טרם שויך','Unassigned')}</option>{handlers.map(h=><option key={h.user_id} value={h.user_id}>{h.display_name} · {roleLabel(h.role,he)}</option>)}</select></label>}<p className="prewrap">{active.cover_letter}</p>{coverage?.[activeKey]&&<SkillFollowup coverage={coverage[activeKey]} lang={lang}/>}{canEdit&&<label>{tr('העברה לשלב','Move to stage')}<select value={active.status} disabled={busy||active.status==='withdrawn'} onChange={e=>void moveFromCard(active,e.target.value)}>{Object.keys(statusText).map(s=><option key={s} value={s}>{labelFor(s)}</option>)}</select></label>}{active.manual?<ManualDetails key={active.id} record={sourceRows.placements.find(r=>r.id===active.id)!} lang={lang} canEdit={canEdit} userId={userId} onSaved={manual.reload}/>:<>{canEdit&&<InternalNotes applicationId={active.id} userId={userId} lang={lang}/>}{active.guest_email&&<><p><bdi dir="ltr">{active.guest_email}</bdi></p><GuestApplicationCv key={active.id} id={active.id} lang={lang}/></>}<Interviews applicationId={active.id} candidateId={active.candidate_id??undefined} lang={lang} canEdit={canEdit}/><ApplicationHistory id={active.id} userId={userId} lang={lang}/>{canEdit&&<TestApplicationDelete key={active.id} id={active.id} lang={lang} onDeleted={()=>{S(null);void onRefresh().catch(()=>E(tr('רענון רשימת ההגשות נכשל','Unable to refresh applications')))}}/>}</>}</section></div>}</section>;
}
