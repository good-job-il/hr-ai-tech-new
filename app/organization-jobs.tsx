'use client';

import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import type {Application,OrganizationJob} from './models';
import type {HiringTarget,RecruitmentListMemory} from '../lib/recruitment-context';
import {db} from '../lib/supabase';
import {useListScroll} from '../lib/use-list-scroll';
import RecruitmentBoard from './recruitment-board';
import OrganizationReports from './organization-reports';
import TestApplicationDelete from './test-application-delete';
import OrganizationJobSharing from './organization-job-sharing';
import JobEditor, {type JobEditorValues} from './job-editor';
import UiIcon from './ui-icon';
import {organizationJobField,structureOrganizationJob} from '../lib/organization-job-content.mjs';
import './organization-workspace-design.css';

export default function OrganizationJobs({jobs,apps,orgId,orgKind,userId,role,lang,busy,onRefresh,onAdd,onSaveEdit,initialJob='',target,memory,onReturn,onCandidateSearch,onCandidateOverview,active=true}:{
  jobs:OrganizationJob[];apps:Application[];orgId:string;orgKind:string;userId:string;role:string;lang:'he'|'en';busy:boolean;
  onRefresh:()=>Promise<void>;onAdd?:()=>void;onSaveEdit?:(id:string,values:JobEditorValues)=>Promise<boolean>;initialJob?:string;
  target?:HiringTarget;memory:RecruitmentListMemory;onReturn?:(origin:NonNullable<HiringTarget['returnTo']>)=>void;active?:boolean;onCandidateSearch?:(job:OrganizationJob)=>void;onCandidateOverview?:(id:string,job:OrganizationJob,clientName?:string)=>void;
}) {
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const [selected,setSelected]=useState(target?.jobId||(memory.jobs?memory.jobs.selected:initialJob));
  const [query,setQuery]=useState(memory.jobs?.query??''),[status,setStatus]=useState(memory.jobs?.status??'all');
  const [visibility,setVisibility]=useState(memory.jobs?.visibility??'all');
  const [tab,setTab]=useState(target?'candidates':memory.jobs?.tab??'candidates');
  const [activeTarget,setActiveTarget]=useState(target);
  const [editingId,setEditingId]=useState('');
  const [boardJob,setBoardJob]=useState('');
  useEffect(()=>{if(tab==='candidates')setBoardJob(selected)},[tab,selected]);
  const [cleanupNotice,setCleanupNotice]=useState('');
  const restoreFocus=useRef('');
  const heading=useRef<HTMLHeadingElement>(null);
  const list=useListScroll<HTMLElement>(memory.jobScroll,active&&!selected&&jobs.length>0,'y');

  useEffect(()=>{
    if(target){
      setActiveTarget(target);
      setSelected(target.jobId);
      setTab('candidates');
      setEditingId('');
    }
  },[target]);
  useEffect(()=>{memory.jobs={query,status,visibility,selected,tab};},[memory,query,status,visibility,selected,tab]);

  useLayoutEffect(()=>{
    if(!active)return;
    if(selected){
      window.scrollTo({top:0,behavior:'instant'});
      heading.current?.focus({preventScroll:true});
    }else if(restoreFocus.current){
      list.current?.querySelector<HTMLButtonElement>('[data-job-row="'+CSS.escape(restoreFocus.current)+'"]')?.focus({preventScroll:true});
      restoreFocus.current='';
    }
  },[active,selected,list]);

  const filtered=useMemo(()=>{
    const term=query.trim().toLocaleLowerCase();
    return jobs.filter(job=>
      (status==='all'||(job.status==='closed'?'closed':'open')===status)&&
      (visibility==='all'||(job.is_public===false?'internal':'public')===visibility)&&
      (job.title+' '+job.location+' '+organizationJobField(job,lang)).toLocaleLowerCase().includes(term)
    );
  },[jobs,query,status,visibility,lang]);
  const job=jobs.find(job=>job.id===selected);
  const clientId=job?.client_id??'';
  const [client,setClient]=useState<{id:string;name:string}|null>(null);
  const clientContext=clientId&&activeTarget?.client?.id===clientId?activeTarget.client:client?.id===clientId?client:null;
  useEffect(()=>{
    if(!active||!clientId||orgKind!=='agency'||activeTarget?.client?.id===clientId||!db)return;
    const request=new AbortController();
    void db.from('agency_clients').select('id,name').eq('id',clientId).eq('organization_id',orgId).abortSignal(request.signal).maybeSingle().then(result=>{
      if(!request.signal.aborted&&!result.error)setClient(result.data);
    });
    return()=>request.abort();
  },[active,clientId,orgId,orgKind,activeTarget?.client?.id]);
  const returnTo=activeTarget?.returnTo;
  const details=useMemo(()=>job?structureOrganizationJob(job):null,[job]);
  const editing=!!job&&editingId===job.id&&tab==='details'&&!!onSaveEdit;
  const jobApps=job?apps.filter(entry=>entry.job?.id===job.id):[];
  const statusLabel=(item:OrganizationJob)=>item.status==='closed'
    ? item.closure_reason==='filled'?t('אוישה','Filled'):t('סגורה','Closed')
    : t('פתוחה להגשות','Open for applications');

  function openJob(id:string) {
    memory.jobScroll.page=window.scrollY;
    setActiveTarget(undefined);
    setTab('candidates');
    setEditingId('');
    setSelected(id);
  }

  function backToList() {
    restoreFocus.current=selected;
    setActiveTarget(undefined);
    setEditingId('');
    setSelected('');
  }

  function finishEditing(){
    setEditingId('');
    heading.current?.focus();
  }

  return <section className="orgJobs organizationJobWorkspace">
    {cleanupNotice&&<p role="alert">{cleanupNotice}</p>}
    {!selected?<section className="organizationJobIndex" ref={list}>
      <div className="orgPageHeading">
        <div><h1>{t('משרות ותהליכים','Jobs & processes')}</h1></div>
        {onAdd&&<button className="gradientButton" onClick={onAdd}><UiIcon name="plus" size={18}/>{t('משרה חדשה','New job')}</button>}
      </div>
      <div className="organizationJobFilters">
        <label>{t('חיפוש משרה','Find job')}<input value={query} placeholder={t('שם המשרה, תחום או מיקום','Job title, field or location')} onChange={e=>setQuery(e.target.value)}/></label>
        <label>{t('סטטוס','Status')}<select value={status} onChange={e=>setStatus(e.target.value)}>
          <option value="all">{t('כל הסטטוסים','All statuses')}</option><option value="open">{t('פתוחות','Open')}</option><option value="closed">{t('סגורות','Closed')}</option>
        </select></label>
        <label>{t('תצוגה באתר','Visibility')}<select value={visibility} onChange={e=>setVisibility(e.target.value)}>
          <option value="all">{t('כל המשרות','All jobs')}</option><option value="public">{t('מפורסמות באתר','Published on the job site')}</option><option value="internal">{t('לא מפורסמות באתר','Not published on the job site')}</option>
        </select></label>
        <button type="button" disabled={!query&&status==='all'&&visibility==='all'} onClick={()=>{setQuery('');setStatus('all');setVisibility('all');}}>{t('ניקוי סינון','Clear filters')}</button>
      </div>
      <ul className="organizationJobRows" aria-label={t('רשימת משרות','Job list')}>
        {filtered.map(item=><li key={item.id}>
          <button type="button" data-job-row={item.id} onClick={()=>openJob(item.id)}>
            <span className="organizationJobRowIcon"><UiIcon name="jobs" size={22}/></span>
            <span className="organizationJobRowText"><strong dir="auto">{item.title}</strong>{item.location&&<small dir="auto">{item.location}</small>}{organizationJobField(item,lang)&&<small dir="auto">{organizationJobField(item,lang)}</small>}</span>
            <span className="organizationJobRowMeta">
              <span className="badge" data-job-status={item.status==='closed'?'closed':'open'}>{statusLabel(item)}</span>            </span>
            <span className="organizationJobRowArrow"><UiIcon name="arrow-forward" size={20}/></span>
          </button>
        </li>)}
      </ul>
      {!filtered.length&&<p className="organizationJobEmpty">{jobs.length?t('אין משרות שמתאימות לסינון.','No jobs match these filters.'):t('אין משרות להצגה.','No jobs to display.')}</p>}
    </section>:<div className="orgJobMain organizationJobDetail">
      <div className="organizationJobBack">
        <button type="button" disabled={editing&&busy} onClick={backToList}><UiIcon name="arrow-forward" size={18}/>{t('חזרה לרשימת המשרות','Back to job list')}</button>
        {onReturn&&returnTo&&<button type="button" disabled={editing&&busy} onClick={()=>onReturn(returnTo)}>{({clients:t('חזרה ללקוח','Back to client'),candidates:t('חזרה למאגר המועמדים','Back to candidate pool'),work:t('חזרה לעבודה שלי','Back to my work'),interviews:t('חזרה לראיונות ולמשימות','Back to interviews and tasks')})[returnTo]}</button>}
      </div>
      {job?<div className="organizationJobCard">
        <header className="organizationJobHeader">
          <span className="organizationJobRowIcon"><UiIcon name="jobs" size={26}/></span>
          <div>{clientContext&&<p className="organizationHiringClient">{t('לקוח','Client')} · <bdi>{clientContext.name}</bdi></p>}<h1 ref={heading} tabIndex={-1} dir="auto">{job.title}</h1><div className="organizationJobHeaderMeta">
            {job.location&&<span dir="auto">{job.location}</span>}<span className="badge" data-job-status={job.status==='closed'?'closed':'open'}>{statusLabel(job)}</span>          </div></div>
          <div className="organizationJobActions">
            {!editing&&onCandidateSearch&&<button type="button" onClick={()=>onCandidateSearch(job)}>{t('חיפוש מועמדים למשרה','Find candidates for this job')}</button>}
            {onSaveEdit&&!editing&&<button type="button" onClick={()=>{setTab('details');setEditingId(job.id)}}>{t('עריכת משרה','Edit job')}</button>}
            {!editing&&job.is_public===true&&job.status==='open'&&<OrganizationJobSharing key={job.id} job={job} lang={lang}/>}
            {!editing&&job.is_public===false&&<TestApplicationDelete
              key={job.id} id={job.id} kind="job" lang={lang} onDeleted={()=>{
                memory.boards.delete(job.id);
                backToList();
                setCleanupNotice('');
                void onRefresh().catch(()=>setCleanupNotice(t('המשרה נמחקה. לא ניתן לרענן את הרשימה.', 'The job was deleted. Could not refresh the list.')));
              }}
            />}
          </div>
        </header>
        <div className="orgViewTabs organizationJobTabs">
          {[['candidates',t('מועמדים למשרה','Applicants')],['details',t('פרטי משרה','Job details')],['activity',t('דוח המשרה','Job report')]].map(([key,label])=>
            <button key={key} type="button" aria-pressed={tab===key} disabled={editing&&busy} onClick={()=>{if(key!==tab)setEditingId('');setTab(key)}}>{label}</button>)}
        </div>
        <div className="organizationJobBody">
          {editing&&onSaveEdit?<JobEditor key={job.id} org={{id:orgId,kind:orgKind}} userId={userId} lang={lang} editing={details??job} busy={busy} onCancel={finishEditing} onSave={async values=>{
            const saved=await onSaveEdit(job.id,values);
            if(saved)finishEditing();
            return saved;
          }}/>
          :tab==='details'&&details?<section className="detailPanel"><dl><div><dt>{t('תחום המשרה','Job field')}</dt><dd dir="auto">{organizationJobField(job,lang)||t('לא צוין','Not specified')}</dd></div></dl><h3>{t('תיאור המשרה','Job description')}</h3><p className="prewrap" dir="auto">{details.description}</p>
            {details.responsibilities&&<><h3>{t('תחומי אחריות','Responsibilities')}</h3><p className="prewrap" dir="auto">{details.responsibilities}</p></>}
            {details.requirements&&<><h3>{t('דרישות','Requirements')}</h3><p className="prewrap" dir="auto">{details.requirements}</p></>}
            {details.benefits&&<><h3>{t('תנאים והטבות','Benefits')}</h3><p className="prewrap" dir="auto">{details.benefits}</p></>}</section>
          :tab==='activity'?<OrganizationReports key={job.id} initialJob={job.id} org={{id:orgId,name:''}} jobs={[job]} apps={jobApps} lang={lang}/>:null}
          {(tab==='candidates'||boardJob===job.id)&&<div className="retainedWorkspaceView" hidden={tab!=='candidates'}><RecruitmentBoard key={job.id} compact initialJob={job.id} target={activeTarget?.jobId===job.id?activeTarget:undefined} memory={memory.boards}
            jobs={[job]} apps={jobApps} visible={active&&tab==='candidates'} clientName={clientContext?.name} onCandidateOverview={onCandidateOverview?id=>onCandidateOverview(id,job,clientContext?.name):undefined} orgId={orgId} userId={userId} role={role} lang={lang} onRefresh={onRefresh}/></div>}
        </div>
      </div>:<p className="organizationJobEmpty" role="status">{jobs.length?t('המשרה אינה זמינה בסביבת עבודה זו.','This job is unavailable in this workspace.'):t('אין משרה זמינה להצגה.','No job is available to display.')}</p>}
    </div>}
  </section>;
}
