'use client';

import {useEffect, useRef, useState, type FormEvent} from 'react';
import {db} from '../lib/supabase';
import type {OrganizationJob} from './models';

type Lang = 'he' | 'en';
export type PoolActionPerson = {user_id:string;display_name:string;status:string;role:string};
export type PoolActionJob = Pick<OrganizationJob,'id'|'title'>;
export type PoolAction = 'note' | 'save' | 'review';
type CandidateLink = {id:string;full_name:string};

export function PoolActionForm({action,candidate,org,user,lang,jobs,people,onDone,onCancel,submitAction,anonymous=false}:{
  action:PoolAction;candidate:CandidateLink;org?:string;user?:string;lang:Lang;jobs:PoolActionJob[];
  people:PoolActionPerson[];onDone:(label:string)=>void;onCancel:()=>void;
  submitAction?: (fields:FormData)=>Promise<void>; anonymous?:boolean;
}) {
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{heading.current?.focus()},[]);
  const title = {note:t('הערה פנימית','Internal note'),save:t('שמירה לרשימה','Save to list'),review:anonymous?t('העברה לרכז המגייס','Send to recruiter'):t('העברה לבדיקה','Request a review')}[action];
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const fields=new FormData(event.currentTarget);
    const note=String(fields.get('note')??'').trim();
    const job=String(fields.get('job')??'')||null;
    setBusy(true);
    setError('');
    try {
      if (submitAction) {
        await submitAction(fields);
      } else {
        const result = action==='note' ? await db!.rpc('add_candidate_internal_note',{candidate:candidate.id,note})
        : action==='review' ? await db!.rpc('request_candidate_staff_review',{
          candidate:candidate.id,job,reviewer:String(fields.get('reviewer')??''),note})
        : await db!.from('candidate_shortlist_items').insert({organization_id:org,user_id:user,candidate_id:candidate.id,job_id:job});
        if(result.error && !(action==='save'&&result.error.code==='23505')) throw result.error;
      }
      onDone(action==='review'?t('הבקשה הועברה לבדיקה','Review requested'):t('נשמר','Saved'));
    }catch{
      setError(action==='review'?t('לא ניתן להעביר לבדיקה. בדקו שלמגייס יש גישה למועמד ולמשרה.','Could not request a review. Check the reviewer’s access to the candidate and job.'):t('לא ניתן לשמור. אפשר לנסות שוב.','Could not save. Try again.'));
    }finally{setBusy(false)}
  }
  return <form className="detailPanel candidatePoolAction" onSubmit={submit}>
    <h3 ref={heading} tabIndex={-1}>{title} · <bdi>{candidate.full_name}</bdi></h3>
    {action!=='note'&&<label>{t('משרה','Job')}<select name="job" required={action==='review'}>
      <option value="">{action==='save'?t('הרשימה האישית שלי','My personal list'):t('בחרו משרה','Select a job')}</option>
      {jobs.map(job=><option key={job.id} value={job.id}>{job.title}</option>)}
    </select></label>}
    {action==='review'&&<label>{t('מגייס לבדיקה','Reviewer')}<select name="reviewer" required>
      <option value="">{t('בחרו מגייס','Select a reviewer')}</option>
      {people.filter(person=>person.user_id!==user&&person.status==='active'&&!['viewer','finance','client'].includes(person.role))
        .map(person=><option key={person.user_id} value={person.user_id}>{person.display_name}</option>)}
    </select></label>}
    {action!=='save'&&<label>{action==='review'?t('הערה למגייס','Note to the reviewer'):t('תוכן ההערה','Note')}
      <textarea name="note" required={action==='note'} maxLength={action==='review'?1000:4000}/>
    </label>}
    {action==='note'&&<p>{t('גלוי לצוות המורשה בלבד','Visible to authorized staff only')}</p>}
    {error&&<p role="alert">{error}</p>}
    <div className="orgToolbar"><button className="gradientButton" disabled={busy}>{title}</button>
      <button type="button" disabled={busy} onClick={onCancel}>{t('ביטול','Cancel')}</button></div>
  </form>;
}

type SavedCandidate={id:string;candidate_id:string;job_id:string|null};
type Review={task_id:string;candidate_id:string;job_id:string;requester:string;reviewer:string;request_note:string;feedback:string|null};
const listPageSize=25;

export function CandidatePoolQueue({kind,org,user,lang,jobs,onOpen}:{
  kind:'saved'|'reviews';org:string;user:string;lang:Lang;jobs:PoolActionJob[];onOpen:(id:string)=>void;
}){
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const [saved,setSaved]=useState<SavedCandidate[]>([]),[reviews,setReviews]=useState<Review[]>([]);
  const [names,setNames]=useState<Record<string,string>>({});
  const [page,setPage]=useState(0),[total,setTotal]=useState(0),[job,setJob]=useState('all');
  const [reload,setReload]=useState(0),[error,setError]=useState(false),[busy,setBusy]=useState(false);
  useEffect(()=>{
    let alive=true;
    setBusy(true);setError(false);setNames({});setSaved([]);setReviews([]);
    async function load(){
      const start=page*listPageSize;
      let list=db!.from('candidate_shortlist_items').select('id,candidate_id,job_id',{count:'exact'}).eq('organization_id',org).eq('user_id',user);
      if(job==='personal') list=list.is('job_id',null);
      else if(job!=='all') list=list.eq('job_id',job);
      const response=kind==='saved' ? await list.order('created_at',{ascending:false}).order('id').range(start,start+listPageSize-1)
        : await db!.from('candidate_staff_reviews').select('task_id,candidate_id,job_id,requester,reviewer,request_note,feedback',{count:'exact'})
          .eq('organization_id',org).order('created_at',{ascending:false}).order('task_id').range(start,start+listPageSize-1);
      if(response.error) throw response.error;
      const rows=response.data??[];
      const cards=await Promise.all([...new Set(rows.map(row=>row.candidate_id))].map(async id=>{
        const result=await db!.rpc('read_organization_candidate',{candidate:id});
        return [id,result.data?.organization_id===org?result.data.full_name:''] as const;
      }));
      if(!alive)return;
      setNames(Object.fromEntries(cards));setTotal(response.count??0);
      if(kind==='saved')setSaved(rows as SavedCandidate[]);else setReviews(rows as Review[]);
      setBusy(false);
    }
    void load().catch(()=>{if(alive){setError(true);setBusy(false)}});
    return()=>{alive=false};
  },[kind,org,user,page,job,reload]);
  async function submitReview(event:FormEvent<HTMLFormElement>,task:string){
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    const result=await db!.rpc('submit_candidate_staff_review',{task,feedback:String(form.get('feedback')??'')});
    if(result.error)setError(true);else setReload(value=>value+1);
  }
  const jobTitle=(id:string|null)=>jobs.find(item=>item.id===id)?.title??(id?t('משרה','Job'):t('הרשימה האישית שלי','My personal list'));
  return <section className="detailPanel candidatePoolQueue" aria-busy={busy}>
    <h2>{kind==='saved'?t('מועמדים שמורים','Saved candidates'):t('בדיקות צוות','Team reviews')}</h2>
    {kind==='saved'&&<label>{t('רשימה','List')}<select value={job} onChange={event=>{setJob(event.target.value);setPage(0)}}>
      <option value="all">{t('כל הרשימות','All lists')}</option>
      <option value="personal">{t('הרשימה האישית שלי','My personal list')}</option>
      {jobs.map(item=><option key={item.id} value={item.id}>{item.title}</option>)}
    </select></label>}
    {busy&&<p role="status">{t('טוען…','Loading…')}</p>}
    {error&&<p role="alert">{t('הפעולה נכשלה. אפשר לנסות שוב.','The action failed. Try again.')}</p>}
    {!busy&&!error&&total===0&&<p>{kind==='saved'?t('אין מועמדים שמורים','No saved candidates'):t('אין בקשות לבדיקה','No review requests')}</p>}
    {saved.filter(row=>names[row.candidate_id]).map(row=><article className="dataRow" key={row.id}>
      <button type="button" onClick={()=>onOpen(row.candidate_id)}>{names[row.candidate_id]}</button>
      <span>{jobTitle(row.job_id)}</span>
      <button type="button" onClick={async()=>{const result=await db!.from('candidate_shortlist_items').delete().eq('id',row.id);if(result.error)setError(true);else{if(saved.length===1&&page>0)setPage(page-1);setReload(value=>value+1)}}}>{t('הסרה מהרשימה','Remove from list')}</button>
    </article>)}
    {reviews.filter(row=>names[row.candidate_id]).map(row=><article className="dataRow" key={row.task_id}>
      <button type="button" onClick={()=>onOpen(row.candidate_id)}>{names[row.candidate_id]}</button>
      <span>{jobTitle(row.job_id)} · {row.feedback?t('התקבל משוב','Feedback received'):t('ממתין למשוב','Awaiting feedback')}</span>
      {row.request_note&&<p dir="auto">{row.request_note}</p>}
      {row.feedback&&<p dir="auto">{row.feedback}</p>}
      {!row.feedback&&row.reviewer===user&&<form onSubmit={event=>void submitReview(event,row.task_id)}>
        <label>{t('משוב פנימי','Internal feedback')}<textarea name="feedback" maxLength={4000} required/></label>
        <button type="submit">{t('שמירת משוב','Save feedback')}</button>
      </form>}
    </article>)}
    {(page>0||total>listPageSize)&&<div className="orgPagination">
      <button disabled={busy||page===0} onClick={()=>setPage(page-1)}>{t('הקודם','Previous')}</button>
      <span>{page+1} / {Math.max(1,Math.ceil(total/listPageSize))}</span>
      <button disabled={busy||(page+1)*listPageSize>=total} onClick={()=>setPage(page+1)}>{t('הבא','Next')}</button>
    </div>}
  </section>;
}
