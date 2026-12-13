'use client';
import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {db} from '../lib/supabase';
import UiIcon from './ui-icon';
import CandidateStaffEventForm, {candidateStaffEventLabels} from './candidate-staff-event-form';
import {candidateStatusLabel,useCandidateStatusNames} from './candidate-search-status';
import type {CandidateCardContext} from '../lib/candidate-card-context';
import './candidate-activity.css';

export type ActivityRow={id:string;source:'native'|'civi';kind:string;title:string;occurred_at:string;source_date_text:string;author_label:string;body:string;job_key:string;job_label:string;client_label:string;document_id:string|null};
export type ActivityData={rows:ActivityRow[];count:number;page_size:number;jobs:{key:string;label:string}[];types:{key:string;label:string}[];can_note:boolean};
const labels:Record<string,[string,string]>={note:['נוספה הערה פנימית','Internal note added'],referral:['שיוך למשרה','Assigned to a job'],status:['עודכן סטטוס','Status updated'],document:['נוסף מסמך','Document added'],interview:['נקבע ראיון','Interview scheduled'],feedback:['משוב לקוח','Client feedback'],whatsapp_draft:['טיוטת WhatsApp — לא נשלחה','WhatsApp draft — not sent'],whatsapp_sending:['WhatsApp — שליחה בתהליך','WhatsApp — sending'],whatsapp_sent:['הודעת WhatsApp — נשלחה לשירות','WhatsApp — accepted by provider'],whatsapp_delivered:['הודעת WhatsApp — נמסרה','WhatsApp — delivered'],whatsapp_read:['הודעת WhatsApp — נקראה','WhatsApp — read'],whatsapp_failed:['הודעת WhatsApp — השליחה נכשלה','WhatsApp — failed'],whatsapp_unknown:['הודעת WhatsApp — תוצאה לא ידועה','WhatsApp — outcome unknown'],whatsapp_received:['התקבלה הודעת WhatsApp','WhatsApp message received']};
const statusLabels:Record<string,[string,string]>={submitted:['הוגש','Submitted'],reviewing:['בטיפול','In review'],interview:['ראיון','Interview'],offer:['הצעה','Offer'],hired:['גויס','Hired'],rejected:['נדחה','Rejected'],withdrawn:['בוטל','Withdrawn']};
export function activityTitle(row:Pick<ActivityRow,'kind'|'title'>,he:boolean){return (labels[row.kind]??candidateStaffEventLabels[row.kind])?.[he?0:1]??row.title??row.kind.replace(/^civi:/,'')}
export function CandidateHistoryIdentity({name,visibility,lang,profile,coordinator}:{name:string;visibility:string;lang:'he'|'en';profile:CandidateCardContext|null;coordinator:string}){
 const t=(he:string,en:string)=>lang==='he'?he:en;
 return <header className="candidateHistoryIdentity">
  <span className="candidateHistoryAvatar" aria-hidden="true">{name.trim().split(/\s+/).slice(0,2).map(part=>Array.from(part)[0]).join('')}</span>
  <div>
   <div className="candidateHistoryName"><h2 dir="auto">{name}</h2><span className="candidateHistoryPool">{visibility==='shared'?t('מאגר משותף','Shared pool'):t('מאגר אישי','Personal pool')}</span></div>
   {profile?.headline&&<p dir="auto">{profile.headline}</p>}
   <dl className="candidateIdentityDetails">
    <div><dt>{t('רישיון נהיגה','Driving license')}</dt><dd><bdi>{profile?.driving_license?.trim()||t('לא צוין','Not specified')}</bdi></dd></div>
    <div><dt>{t('זמינות','Availability')}</dt><dd><bdi>{profile?.availability?.trim()||t('לא צוינה','Not specified')}</bdi></dd></div>
    <div><dt>{t('רכז מטפל','Assigned recruiter')}</dt><dd><bdi>{coordinator}</bdi></dd></div>
   </dl>
  </div>
 </header>;
}
function rowTone(row:ActivityRow){const kind=row.kind;return /phone|שיחה|טלפון|ענה/.test(kind)?'phone':/status|סטטוס|סינון|feedback/.test(kind)?'status':/document|מסמך|קו"ח|קורות/.test(kind)?'document':/referral|הפניה/.test(kind)?'referral':'note'}
function ActivityBody({body,status}:{body:string;status:boolean}){const parts=status&&body.length<100?body.split(' → '):[];return parts.length===2?<p className="activityStatusFlow"><bdi>{parts[0]}</bdi><span aria-hidden="true">→</span><bdi>{parts[1]}</bdi></p>:<p className="activityBody" dir="auto">{body}</p>}

export default function CandidateActivity({candidate,org,lang,onDocuments,noteActionTarget}:{candidate:string;org?:string;lang:'he'|'en';onDocuments:()=>void;noteActionTarget?:HTMLElement|null}){
 const he=lang==='he',t=(a:string,b:string)=>he?a:b;
 const [job,J]=useState(''),[kind,K]=useState(''),[query,Q]=useState(''),[search,S]=useState(''),[page,P]=useState(0),[reload,R]=useState(0);
 const [response,D]=useState<{candidate:string;data:ActivityData}|null>(null),[busy,B]=useState(true),[error,E]=useState('');
 const [noteOpen,O]=useState(false),[note,N]=useState(''),[saving,V]=useState(false),[noteError,NE]=useState('');
 const [eventOpen,setEventOpen]=useState(false);
 const {names}=useCandidateStatusNames(org,lang);
 const sequence=useRef(0),current=useRef(candidate);current.current=candidate;
 const data=response?.candidate===candidate?response.data:null;
 useEffect(()=>{J('');K('');Q('');S('');P(0);D(null);O(false);N('');NE('');V(false);setEventOpen(false)},[candidate]);
 useEffect(()=>{const timer=setTimeout(()=>{S(query);P(0)},250);return()=>clearTimeout(timer)},[query]);
 useEffect(()=>{const request=++sequence.current,controller=new AbortController();B(true);E('');
  if(!db){E('unavailable');B(false);return}
  void Promise.resolve(db.rpc('candidate_activity',{candidate,job_filter:job,event_filter:kind,search_query:search,page}).abortSignal(controller.signal)).then(result=>{
   if(controller.signal.aborted||sequence.current!==request)return;
   B(false);if(result.error){D(null);E(result.error.code==='PGRST202'?'unavailable':'failed')}
   else if(result.data&&Array.isArray(result.data.rows)&&Array.isArray(result.data.jobs)&&Array.isArray(result.data.types)){D({candidate,data:result.data as ActivityData})}
   else{D(null);E('failed')}
  }).catch(()=>{if(!controller.signal.aborted&&sequence.current===request){B(false);D(null);E('failed')}});return()=>{controller.abort();++sequence.current};
 },[candidate,job,kind,search,page,reload]);
 const date=(value:string,options?:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat(he?'he-IL':'en-GB',{timeZone:'Asia/Jerusalem',...options}).format(new Date(value));
 const dayKey=(value:string)=>date(value,{year:'numeric',month:'2-digit',day:'2-digit'});
 const today=dayKey(new Date().toISOString());
 const eventAction=data?.can_note&&<button type="button" aria-expanded={eventOpen} onClick={()=>{setEventOpen(!eventOpen);O(false)}}>{t('תיעוד פעילות','Record activity')}</button>;
 const noteAction=data?.can_note&&<button type="button" className="gradientButton" aria-expanded={noteOpen} onClick={()=>{O(!noteOpen);setEventOpen(false);NE('')}}><UiIcon name="plus" size={20}/>{t('הוספת הערה','Add note')}</button>;
 return <section className="candidateActivity" aria-label={t('היסטוריה ופעילות','History & activity')} aria-busy={busy}>
  <div className="activityHeading"><div><h3>{t('היסטוריה ופעילות','History & activity')}</h3><p>{t('כל הפעילות וההפניות של המועמד, במקום אחד.','The candidate’s activity and referrals in one place.')}</p></div>{noteActionTarget?createPortal(<>{eventAction}{noteAction}</>,noteActionTarget):noteActionTarget===undefined?<div className="activityActions">{eventAction}{noteAction}</div>:null}</div>
  <p className="activityPrivacy"><UiIcon name="lock" size={16}/>{t('המידע גלוי לצוות המורשה בלבד','Visible to authorized staff only')}</p>
  {eventOpen&&data?.can_note&&<CandidateStaffEventForm key={candidate} candidate={candidate} lang={lang} jobs={data.jobs.filter(option=>/^[a-f0-9-]{36}$/i.test(option.key))} onCancel={()=>setEventOpen(false)} onSaved={()=>{if(current.current!==candidate)return;setEventOpen(false);J('');K('');Q('');S('');P(0);R(x=>x+1)}}/>}
  {noteOpen&&data?.can_note&&<form className="activityNoteForm" onSubmit={async e=>{e.preventDefault();if(!db||!note.trim())return;const target=candidate;V(true);NE('');const result=await db.rpc('add_candidate_internal_note',{candidate:target,note:note.trim()});if(current.current!==target)return;V(false);if(result.error)NE(t('ההערה לא נשמרה. אפשר לנסות שוב.','The note was not saved. Please retry.'));else{N('');O(false);P(0);R(x=>x+1)}}}><label>{t('הערה פנימית','Internal note')}<textarea required maxLength={4000} value={note} onChange={e=>N(e.target.value)}/></label><small>{t('ההערה נשמרת לצוות בלבד. היא לא תישלח למועמד או ללקוח.','Saved for staff only. Nothing is sent to the candidate or client.')}</small><div><button className="gradientButton" disabled={saving||!note.trim()}>{t('שמירת הערה','Save note')}</button><button type="button" disabled={saving} onClick={()=>O(false)}>{t('ביטול','Cancel')}</button></div>{noteError&&<p role="alert">{noteError}</p>}</form>}
  <div className="activityFilters"><label>{t('משרה','Job')}<select value={job} onChange={e=>{J(e.target.value);P(0)}}><option value="">{t('כל המשרות','All jobs')}</option>{data?.jobs.map(option=><option key={option.key} value={option.key}>{option.label||t('משרה ללא כותרת במקור','Untitled source job')}</option>)}</select></label><label>{t('סוג אירוע','Event type')}<select value={kind} onChange={e=>{K(e.target.value);P(0)}}><option value="">{t('כל סוגי האירועים','All event types')}</option>{data?.types.map(option=><option key={option.key} value={option.key}>{option.key.startsWith('civi:')?'Civi · ':''}{activityTitle({kind:option.key,title:option.label},he)}</option>)}</select></label><label className="activitySearch">{t('חיפוש בהיסטוריה','Search history')}<span><UiIcon name="search" size={18}/><input value={query} maxLength={300} placeholder={t('חיפוש בהיסטוריה','Search history')} onChange={e=>Q(e.target.value)}/></span></label><button className="activityClear" onClick={()=>{J('');K('');Q('');S('');P(0)}}>{t('ניקוי סינון','Clear filters')}</button></div>
  <div className="activitySources"><span>{t('מקורות:','Sources:')}</span><span className="activitySource native" dir="ltr">hr-ai.tech</span><span className="activitySource civi" dir="ltr">Civi</span>{data&&<small>{data.count.toLocaleString(he?'he-IL':'en-GB')} {t('אירועים','events')}</small>}</div>
  {busy?<p role="status" className="activityEmpty">{t('טוען היסטוריה…','Loading history…')}</p>:error?<div className="activityEmpty"><p role="alert">{error==='unavailable'?t('היסטוריית הפעילות עדיין אינה זמינה בסביבה זו.','Activity history is not available in this environment yet.'):t('לא ניתן לטעון את ההיסטוריה. בדוק את החיבור וההרשאה.','Unable to load history. Check your connection and access.')}</p><button onClick={()=>R(x=>x+1)}>{t('ניסיון נוסף','Retry')}</button></div>:!data?.rows.length?<div className="activityEmpty"><UiIcon name="history" size={30}/><h4>{job||kind||search?t('לא נמצאו אירועים התואמים לסינון','No events match your filters'):t('עדיין אין פעילות להצגה','No activity to display yet')}</h4><p>{t('יוצגו כאן פעילות שנרשמה במערכת ואירועי Civi שיובאו למועמד הזה.','Recorded activity and Civi events imported for this candidate will appear here.')}</p></div>:<ol className="activityTimeline">{data.rows.map((row,index)=>{
   const day=dayKey(row.occurred_at),previous=index?dayKey(data.rows[index-1].occurred_at):'';
   const tone=rowTone(row),body=row.kind==='status'?(statusLabels[row.body]?.[he?0:1]??row.body):row.kind==='candidate_search_status'?row.body.split(' → ').map(value=>candidateStatusLabel(value,lang,names)).join(' → '):row.body;
   return <li key={row.id}>{(index===0||(day!==today&&previous===today))&&<h4 className="activityDay">{day===today?t('היום','Today'):t('היסטוריה קודמת','Earlier history')}</h4>}<article className={'activityEvent tone-'+tone}><span className="activityEventIcon"><UiIcon name={tone==='phone'?'phone':tone==='document'?'mine':tone==='referral'?'referral':tone==='status'?'refresh':'chat'} size={29}/></span><div className="activityEventMain"><div className="activityEventTitle"><strong>{activityTitle(row,he)}</strong><span className={'activitySource '+row.source}>{row.source==='civi'?t('מקור: Civi','Source: Civi'):'hr-ai.tech'}</span></div>{body&&(body.length>240?<><p className="activityBody activityExcerpt" dir="auto">{body.slice(0,body.indexOf('\n')>0?body.indexOf('\n'):160)}</p><details className="activityBody"><summary>{t('הצגת פרטים','Show details')}</summary><p dir="auto">{body}</p></details></>:<ActivityBody body={body} status={tone==='status'&&(row.source==='civi'||row.kind==='candidate_search_status')}/>)}<div className="activityContext">{row.job_label&&<span>{t('משרה: ','Job: ')}<bdi>{row.job_label}</bdi></span>}{row.client_label&&<span>{t('לקוח: ','Client: ')}<bdi>{row.client_label}</bdi></span>}{row.source==='civi'&&<small>{t('רישום היסטורי','Historical record')}</small>}</div>{row.document_id&&<button className="activityDocument" onClick={onDocuments}><UiIcon name="mine" size={17}/>{t('צפייה במסמך','View document')}</button>}</div><div className="activityEventMeta"><time dateTime={row.occurred_at}><bdi>{row.source_date_text||date(row.occurred_at,{dateStyle:'short',timeStyle:'short'})}</bdi></time><span dir="auto">{row.author_label||(row.source==='civi'?t('לא צוין במקור','Not recorded in source'):t('המערכת','System'))}</span></div></article></li>
  })}</ol>}
  {!busy&&data&&data.count>25&&<nav className="activityPagination" aria-label={t('דפדוף בהיסטוריה','History pages')}><button disabled={page===0} onClick={()=>P(x=>x-1)}>{t('הקודם','Previous')}</button><span>{page+1} / {Math.ceil(data.count/25)}</span><button disabled={(page+1)*25>=data.count} onClick={()=>P(x=>x+1)}>{t('הבא','Next')}</button></nav>}
 </section>
}
