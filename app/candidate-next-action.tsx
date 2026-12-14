'use client';

import {useEffect,useState} from 'react';
import {db} from '../lib/supabase';
import type {HiringTarget} from '../lib/recruitment-context';
import {statusText,type Job} from './models';
import type {Followup} from './recruitment-applicant-row';

type Placement={id:string;job_id:string;status:string};

export default function CandidateNextAction({org,candidate,jobs,lang,onOpen,allowEdit=false,onSaved}:{
  org:string;candidate:string;jobs:Job[];lang:'he'|'en';onOpen:(target:HiringTarget)=>void;allowEdit?:boolean;onSaved?:()=>void;
}){
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const [rows,setRows]=useState<Placement[]|null>(null),[failed,setFailed]=useState(false);
  useEffect(()=>{
    if(!db)return;
    const abort=new AbortController();
    void db.from('candidate_placements').select('id,job_id,status').eq('organization_id',org).eq('candidate_id',candidate)
      .in('status',['submitted','reviewing','interview','offer']).order('created_at',{ascending:false}).limit(5)
      .abortSignal(abort.signal).then(({data,error})=>{
        if(abort.signal.aborted)return;
        if(error)setFailed(true);else setRows(data??[]);
      });
    return()=>abort.abort();
  },[org,candidate]);
  if(failed)return <p role="status">{t('לא ניתן היה לטעון את השיוכים הפעילים.','Unable to load active assignments.')}</p>;
  if(rows===null)return allowEdit?<p role="status">{t('טוען שיוכים פעילים…','Loading active assignments…')}</p>:null;
  if(!rows.length)return allowEdit?<p>{t('יש לשייך את המועמד למשרה כדי לקבוע פעולת המשך.','Assign the candidate to a job to set a follow-up.')}</p>:null;
  return <section className="workflowCandidateAssignments" aria-label={t('שיוכים פעילים','Active assignments')}>
    <b>{t('שיוכים פעילים','Active assignments')}</b>
    {rows.map(row=>{
      const job=jobs.find(job=>job.id===row.job_id);
      if(!job)return null;
      return <div className="workflowNext" key={row.id}>
        <strong dir="auto">{job.title}</strong>
        <span className="badge workflowStatus" data-stage={row.status}>{statusText[row.status]?.[lang==='he'?0:1]}</span>
        {allowEdit&&<FollowupEditor placement={row} lang={lang} onSaved={onSaved}/>}
        <button type="button" onClick={()=>onOpen({jobId:row.job_id,recordId:row.id,manual:true})}>{t('פתיחת התהליך במשרה','Open in recruitment process')}</button>
      </div>;
    })}
  </section>;
}

function FollowupEditor({placement,lang,onSaved}:{placement:Placement;lang:'he'|'en';onSaved?:()=>void}){
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const [open,setOpen]=useState(false);
  const [current,setCurrent]=useState<Followup|null>();
  const [error,setError]=useState(false);
  const [saving,setSaving]=useState(false);
  const [saved,setSaved]=useState(false);
  useEffect(()=>{
    if(!open||!db)return;
    const request=new AbortController();
    void db.rpc('recruitment_job_followups',{job:placement.job_id}).abortSignal(request.signal).then(result=>{
      if(request.signal.aborted)return;
      if(result.error)setError(true);
      else setCurrent((result.data as Followup[]|null)?.find(row=>row.manual&&row.record_id===placement.id)??null);
    });
    return()=>request.abort();
  },[open,placement.id,placement.job_id]);

  return <div className="candidateFollowupEditor">
    <button type="button" aria-expanded={open} onClick={()=>{setCurrent(undefined);setError(false);setSaved(false);setOpen(!open)}}>
      {t('קביעת פעולת המשך','Set next action')}
    </button>
    {saved&&<p role="status">{t('פעולת ההמשך נשמרה.','Next action saved.')}</p>}
    {open&&(current===undefined?<p role={error?'alert':'status'}>{error?t('טעינת המעקב נכשלה.','Could not load the follow-up.'):t('טוען מעקב…','Loading follow-up…')}</p>:
      <form onSubmit={async event=>{
        event.preventDefault();
        if(!db||saving)return;
        const form=new FormData(event.currentTarget);
        const title=String(form.get('action')??'').trim();
        if(!title)return;
        setSaving(true);setError(false);
        try{
          const r=await db.rpc('save_recruitment_followup',{
            record_id:placement.id,manual:true,next_action:title,due_date:form.get('due')||null,
            field_values:current?.field_values??{},coordinator:current?.coordinator??null,update_coordinator:false,
            previous_revision:current?.revision??null,expected_stage:placement.status,target_stage:null,
          });
          if(r.error)throw r.error;
          setOpen(false);setSaved(true);onSaved?.();
        }catch{setError(true)}finally{setSaving(false)}
      }}>
        <label>{t('פעולה הבאה','Next action')}<input name="action" required maxLength={240} defaultValue={current?.next_action} disabled={saving}/></label>
        <label>{t('מועד יעד','Due date')}<input name="due" type="date" defaultValue={current?.due_date??''} disabled={saving}/></label>
        <button disabled={saving}>{t('שמירת מעקב','Save follow-up')}</button>
        {error&&<p role="alert">{t('המעקב לא נשמר. פתחו מחדש את העריכה ונסו שוב.','Could not save the follow-up. Reopen the editor and try again.')}</p>}
      </form>)}
  </div>;
}
