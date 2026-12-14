'use client';
import {useEffect,useState} from 'react';
import {db} from '../lib/supabase';
import {useCapabilities} from '../lib/workspace-permissions';
import type {CandidateSearchEntry,CandidateSearchScope,HiringTarget} from '../lib/recruitment-context';
import type {Application} from './models';
import UiIcon from './ui-icon';
import './recruitment-work.css';

type Task={id:string;title:string;due_date:string|null;assigned_to:string|null;created_by:string};
type Interview={id:string;starts_at:string;notes:string;target:HiringTarget;owner:string|null};
type QueueEvent={kind:'approval'|'client_feedback';event_id:string;job_id:string;record_id:string;job_title:string;candidate_name:string;occurred_at:string};
type FollowupBucket='today'|'overdue'|'missing'|'task_reminders'|'waiting_feedback';
type FollowupItem={queue_name?:FollowupBucket;record_id:string;manual:boolean;job_id:string|null;job_title:string|null;candidate_name:string|null;next_action:string|null;due_date:string|null;task_title:string|null;shared_at:string|null};
type FollowupQueue=Record<FollowupBucket,number>&{page:number;items:FollowupItem[]};
type WorkView='attention'|'tasks'|'interviews'|'applications'|QueueEvent['kind']|FollowupBucket;
function isFollowupBucket(view:WorkView):view is FollowupBucket {
  return view==='today'||view==='overdue'||view==='missing'||view==='task_reminders'||view==='waiting_feedback';
}

export default function OrganizationDaily({org,userId,lang,applications,onNavigate,onCandidateSearch,interviewsOnly=false,active=true}:{
  org:{id:string;name:string;kind?:string}; userId:string; lang:'he'|'en'; applications:Application[];
  onNavigate:(view:string,target?:HiringTarget)=>void;
  onCandidateSearch?:(entry:CandidateSearchEntry)=>void;
  interviewsOnly?:boolean;active?:boolean;
}) {
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const cap=useCapabilities(org.id),agency=org.kind==='agency';
  const showCandidateSearchShortcut=!interviewsOnly&&!!onCandidateSearch;
  const [tasks,setTasks]=useState<Task[]>([]),[interviews,setInterviews]=useState<Interview[]>([]);
  const [events,setEvents]=useState<QueueEvent[]>([]),[taskCount,setTaskCount]=useState<number|null>(null);
  const [personal,setPersonal]=useState(false);
  const [tab,setTab]=useState<WorkView>(interviewsOnly?'interviews':'attention');
  const [candidateTerm,setCandidateTerm]=useState('');
  const [candidateScope,setCandidateScope]=useState<CandidateSearchScope>('experience_query');
  const [show,setShow]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true),[queueError,setQueueError]=useState(false);
  const [reload,setReload]=useState(0);
  const [applicantNames,setApplicantNames]=useState<Record<string,string>>({});
  const [applicationPage,setApplicationPage]=useState(0);
  const [followupPage,setFollowupPage]=useState(0);
  const [followupRequest,setFollowupRequest]=useState(0);
  const [followup,setFollowup]=useState<{key:string;data:FollowupQueue|null}>();
  const bucket=isFollowupBucket(tab)?tab:tab==='attention'?'priority':'summary';
  const followupKey=org.id+':'+userId+':'+bucket+':'+followupPage+':'+followupRequest+':'+reload+':'+personal;
  const followupReady=followup?.key===followupKey;
  const newApplications=applications.filter(a=>a.status==='submitted'&&a.job?.organization_id===org.id&&(!personal||a.handler_id===userId))
    .sort((a,b)=>a.created_at.localeCompare(b.created_at));
  const pageCount=Math.ceil(newApplications.length/20);
  const visiblePage=Math.min(applicationPage,Math.max(0,pageCount-1));
  const pageApplications=newApplications.slice(visiblePage*20,(visiblePage+1)*20);
  const applicantIds=Array.from(new Set([...newApplications.slice(0,20),...pageApplications].map(item=>item.candidate_id).filter(Boolean))).join(',');
  const locale=lang==='he'?'he-IL':'en-GB';
  const dateTime=(value:string)=>new Date(value).toLocaleString(locale,{dateStyle:'short',timeStyle:'short'});
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jerusalem',dateStyle:'short'}).format(new Date());

  useEffect(()=>{
    if(interviewsOnly||!active||!db)return;
    const controller=new AbortController();
    const refresh=()=>setFollowupRequest(value=>value+1);
    window.addEventListener('focus',refresh);
    const load=db.rpc('recruitment_followup_queue',{org:org.id,bucket,page_index:followupPage,personal}).abortSignal(controller.signal);
    void load.then(({data,error})=>{
      if(!controller.signal.aborted)setFollowup({key:followupKey,data:error?null:data});
    },()=>{
      if(!controller.signal.aborted)setFollowup({key:followupKey,data:null});
    });
    return ()=>{controller.abort();window.removeEventListener('focus',refresh);};
  },[active,interviewsOnly,followupKey,org.id,bucket,followupPage]);

  useEffect(()=>{
    if(!active||!db)return;
    const abort=new AbortController(),signal=abort.signal,from=new Date().toISOString();
    async function load(){
      let taskQuery=db!.from('recruitment_tasks').select('id,title,due_date,assigned_to,created_by',{count:'exact'}).eq('organization_id',org.id).eq('done',false);
      if(personal)taskQuery=taskQuery.or('assigned_to.eq.'+userId+',and(assigned_to.is.null,created_by.eq.'+userId+')');
      const [taskResult,manual,web,queue]=await Promise.all([
        taskQuery
          .order('due_date',{ascending:true,nullsFirst:false}).limit(50).abortSignal(signal),
        db!.from('placement_interviews').select('id,starts_at,notes,placement_id,placement:candidate_placements!inner(organization_id,job_id,created_by)')
          .eq('placement.organization_id',org.id).is('cancelled_at',null).gte('starts_at',from).order('starts_at').limit(10).abortSignal(signal),
        db!.from('interviews').select('id,starts_at,notes,application_id,application:applications!inner(job_id,handler_id,job:jobs!inner(organization_id))')
          .eq('application.job.organization_id',org.id).is('cancelled_at',null).gte('starts_at',from).order('starts_at').limit(10).abortSignal(signal),
        agency&&!interviewsOnly?db!.rpc('recruitment_work_queue',{org:org.id}).abortSignal(signal):Promise.resolve({error:null,data:[]}),
      ]);
      if(signal.aborted)return;
      setLoading(false);
      setError(taskResult.error||manual.error||web.error?t('חלק מהנתונים לא נטענו.','Some work items could not be loaded.'):'');
      setQueueError(!!queue.error);
      if(!taskResult.error){setTasks(taskResult.data??[]);setTaskCount(taskResult.count??0);}
      const manualItems=(manual.data??[]) as unknown as {id:string;starts_at:string;notes:string;placement_id:string;placement:{job_id:string;created_by:string}}[];
      const webItems=(web.data??[]) as unknown as {id:string;starts_at:string;notes:string;application_id:string;application:{job_id:string;handler_id:string|null}}[];
      setInterviews([
        ...manualItems.map(row=>({id:row.id,starts_at:row.starts_at,notes:row.notes,target:{jobId:row.placement.job_id,recordId:row.placement_id,manual:true},owner:row.placement.created_by})),
        ...webItems.map(row=>({id:row.id,starts_at:row.starts_at,notes:row.notes,target:{jobId:row.application.job_id,recordId:row.application_id},owner:row.application.handler_id})),
      ].filter(row=>!personal||row.owner===userId).sort((a,b)=>a.starts_at.localeCompare(b.starts_at)).slice(0,10));
      setEvents(queue.error?[]:queue.data as QueueEvent[]);
    }
    void load().catch(()=>{if(!signal.aborted){setLoading(false);setError(t('טעינת העבודה נכשלה.','Unable to load your work.'));}});
    return()=>abort.abort();
  },[active,org.id,userId,agency,interviewsOnly,reload,lang,personal]);

  useEffect(()=>{
    if(interviewsOnly||!applicantIds)return;
    const abort=new AbortController();
    void db!.from('candidate_profiles').select('user_id,full_name').in('user_id',applicantIds.split(',')).abortSignal(abort.signal).then(result=>{
      if(!abort.signal.aborted&&!result.error)setApplicantNames(Object.fromEntries(result.data.map(row=>[row.user_id,row.full_name])));
    });
    return()=>abort.abort();
  },[interviewsOnly,applicantIds]);

  async function update(run:()=>PromiseLike<{error:unknown}>){
    setError('');setBusy(true);
    try{
      const result=await run();
      if(result.error)setError(t('העדכון לא נשמר. אפשר לנסות שוב.','The update could not be saved. Please retry.'));
      else setReload(value=>value+1);
      return !result.error;
    } catch {
      setError(t('העדכון לא נשמר. אפשר לנסות שוב.','The update could not be saved. Please retry.'));
      return false;
    } finally {setBusy(false);}
  }

  const approvals=events.filter(item=>item.kind==='approval');
  const feedback=events.filter(item=>item.kind==='client_feedback');
  const tabs:{id:WorkView;label:string;icon:string;count?:number|null}[]=[
    {id:'tasks',label:t('משימות פתוחות','Open tasks'),icon:'tasks',count:taskCount},
    {id:'interviews',label:t('ראיונות קרובים','Upcoming interviews'),icon:'interviews'},
  ];
  if(!interviewsOnly){
    tabs.unshift(
      {id:'today',label:t('לטיפול היום','Due today'),icon:'calendar',count:followup?.data?.today},
      {id:'overdue',label:t('באיחור','Overdue'),icon:'tasks',count:followup?.data?.overdue},
      {id:'missing',label:t('ללא פעולת המשך','No next action'),icon:'jobs',count:followup?.data?.missing},
      {id:'task_reminders',label:t('תזכורות למשימות','Task reminders'),icon:'notifications',count:followup?.data?.task_reminders},
    );
    tabs.unshift({id:'applications',label:t('מועמדויות חדשות','New applications'),icon:'jobs',count:newApplications.length});
    if(agency){
      tabs.unshift({id:'client_feedback',label:t('משוב מלקוחות','Client feedback'),icon:'chat',count:queueError?null:feedback.length});
      tabs.push({id:'waiting_feedback',label:t('ממתינים למשוב','Awaiting feedback'),icon:'chat',count:followup?.data?.waiting_feedback});
      if(cap.can('approvals.manage'))tabs.unshift({id:'approval',label:t('הפניות לאישור','Referrals to approve'),icon:'mine',count:queueError?null:approvals.length});
    }
  }
  if(!interviewsOnly)tabs.unshift({id:'attention',label:t('דורש טיפול','Needs attention'),icon:'tasks'});
  const activeTab=tabs.some(item=>item.id===tab)?tab:tabs[0].id;
  const showingFollowup=isFollowupBucket(activeTab);
  const followupPages=showingFollowup&&followup?.data?Math.ceil(followup.data[activeTab]/20):0;
  const followupEmpty:Record<FollowupBucket,string>={
    today:t('אין פעולות מעקב להיום.','No follow-ups due today.'),
    overdue:t('אין פעולות מעקב באיחור.','No overdue follow-ups.'),
    missing:t('לכל המועמדויות הפעילות בתור יש פעולת המשך.','All active applications in this queue have a next action.'),
    task_reminders:t('אין משימות פתוחות שהגיע מועדן.','No open tasks are due.'),
    waiting_feedback:t('אין הפניות שממתינות למשוב.','No referrals are awaiting feedback.'),
  };
  const chooseTab=(view:WorkView)=>{
    setFollowupPage(0);
    setTab(view);
  };
  const myAssignments=newApplications;
  const urgentTasks=tasks.filter(task=>task.due_date&&task.due_date<=today);
  const attention:{id:string;text:string;context?:string;detail:string;label:string;run:()=>void;kind:string;time:boolean;owner?:string}[]=[
    ...(followupReady&&bucket==='priority'?followup?.data?.items??[]:[]).map(item=>({
      id:item.record_id,text:item.candidate_name||t('מועמדות','Application'),context:item.job_title??undefined,
      detail:item.due_date||item.shared_at||today,time:!!item.shared_at,kind:item.queue_name??'missing',
      label:t('פתיחת מעקב במשרה','Open follow-up in job'),
      run:()=>{if(item.job_id)open({jobId:item.job_id,recordId:item.record_id,manual:item.manual})},
    })),
    ...urgentTasks.map(task=>({id:task.id,text:task.title,detail:task.due_date!,label:t('פתיחת משימות','Open tasks'),run:()=>setTab('tasks'),kind:task.due_date!<today?'overdue':'task',time:false})),
    ...[...(cap.can('approvals.manage')?approvals:[]),...feedback].map(event=>({
      id:event.event_id,text:event.candidate_name,context:event.job_title,detail:event.occurred_at,time:true,kind:event.kind,
      label:event.kind==='approval'?t('בדיקת בקשה','Review request'):t('פתיחת משוב','Open feedback'),
      run:()=>open({jobId:event.job_id,recordId:event.record_id,manual:true}),
    })),
    ...myAssignments.slice(0,20).map(item=>({
      id:item.id,text:item.guest_email||applicantNames[item.candidate_id??'']||t('מועמדות חדשה','New application'),context:item.job?.title,detail:item.created_at,time:true,kind:'submitted',
      label:t('פתיחת מועמדות','Open application'),run:()=>open({jobId:item.job!.id,recordId:item.id}),
      owner:item.handler_id===userId?t('משויך אליי','Assigned to me'):t('טרם שויך','Unassigned'),
    })),
    ...interviews.map(item=>({
      id:item.id,text:t('ראיון מתוכנן','Scheduled interview'),detail:item.starts_at,time:true,kind:'interview',
      label:t('פתיחה במשרה','Open in job'),run:()=>open(item.target),
    })),
  ];
  const priority:Record<string,number>={overdue:0,task:1,today:1,client_feedback:2,approval:3,interview:4,submitted:5,missing:6,waiting_feedback:7};
  attention.sort((a,b)=>(priority[a.kind]??8)-(priority[b.kind]??8)||a.detail.localeCompare(b.detail));
  const attentionLabels:Record<string,string>={approval:t('ממתין לאישור','Awaiting approval'),client_feedback:t('משוב חדש','New feedback'),submitted:t('הגשה חדשה','New application'),interview:t('ראיון','Interview'),overdue:t('עבר המועד','Overdue'),task:t('לטיפול היום','Due today'),today:t('לטיפול היום','Due today'),missing:t('ללא פעולת המשך','No next action'),waiting_feedback:t('ממתין למשוב','Awaiting feedback')};
  const open=(target:HiringTarget)=>onNavigate('org-jobs',target);
  const openLabel=t('פתיחה במשרה','Open in job');
  function completeTask(id:string){
    return update(()=>db!.from('recruitment_tasks').update({done:true}).eq('organization_id',org.id).eq('id',id));
  }
  return <section className="orgDaily">
    <div className="orgPageHeading"><div><span className="eyebrow" dir="auto">{org.name}</span>
      <h1>{interviewsOnly?t('ראיונות ומשימות','Interviews and tasks'):t('העבודה שלי','My work')}</h1>
      {!interviewsOnly&&<p>{t('פתחו פריט כדי להמשיך לטפל בו.','Open an item to continue working on it.')}</p>}
    </div>
      {(showCandidateSearchShortcut||cap.can('tasks.manage'))&&<div className="orgToolbar">
        {showCandidateSearchShortcut&&<a className="outlineButton orgCandidateSearchShortcut" href="/?view=employer-search">
          <UiIcon name="search" size={18}/>{t('חיפוש מועמדים','Candidate search')}
        </a>}
        {cap.can('tasks.manage')&&<button className="gradientButton" onClick={()=>setShow(!show)}>+ {t('הוספת משימה','Add task')}</button>}
      </div>}
    </div>
    {error&&<p role="status" className="message">{error}</p>}
    {show&&<form className="detailPanel orgInlineForm" onSubmit={async event=>{
      event.preventDefault();const data=new FormData(event.currentTarget);
      if(await update(()=>db!.from('recruitment_tasks').insert({organization_id:org.id,created_by:userId,title:String(data.get('title')).trim(),due_date:String(data.get('due'))||null})))setShow(false);
    }}><h2>{t('משימה חדשה','New task')}</h2><label>{t('משימה','Task')}<input name="title" required maxLength={240}/></label>
      <label>{t('מועד','Due date')}<input name="due" type="date"/></label>
      <button disabled={busy}>{t('שמירה','Save')}</button><button type="button" onClick={()=>setShow(false)}>{t('ביטול','Cancel')}</button>
    </form>}
    {!interviewsOnly&&<div className="orgViewTabs workScope" role="group" aria-label={t('היקף תור העבודה','Work queue scope')}>
      <button type="button" aria-pressed={personal} onClick={()=>{if(!personal){setLoading(true);setPersonal(true);setFollowupPage(0);setApplicationPage(0)}}}>{t('שלי','Mine')}</button>
      <button type="button" aria-pressed={!personal} onClick={()=>{if(personal){setLoading(true);setPersonal(false);setFollowupPage(0);setApplicationPage(0)}}}>{t('הצוות','Team')}</button>
    </div>}
    <section className="orgTablePanel recruitmentQueue" id="recruitment-work-items" aria-busy={showingFollowup?!followupReady:loading}>
      {(!interviewsOnly&&activeTab!=='attention'&&activeTab!=='interviews')&&<h2 className="recruitmentQueueTitle">{tabs.find(item=>item.id===activeTab)?.label}</h2>}
      <div className="orgViewTabs">{tabs.filter(item=>interviewsOnly||item.id==='attention'||item.id==='interviews').map(item=><button key={item.id} aria-pressed={activeTab===item.id} onClick={()=>chooseTab(item.id)}>
        <UiIcon name={item.icon} size={17}/> {item.label} {item.count!=null&&<span className="badge">{item.count}</span>}
      </button>)}</div>
      {(showingFollowup?!followupReady:loading)&&<p className="queueEmpty" role="status">{t('טוען את העבודה שלך…','Loading your work…')}</p>}
      {showingFollowup&&followupReady&&(followup?.data?<div>
        {followup.data.items.map(item=><article className="orgWorkRow workflowQueueRow recruitmentFollowupRow" key={String(item.manual)+item.record_id}>
          <div><b dir="auto">{item.task_title||item.candidate_name||t('מועמדות','Application')}</b><small dir="auto">{item.job_title}</small></div>
          {item.next_action&&<span dir="auto">{item.next_action}</span>}
          {item.due_date&&<time className={item.due_date<today?'badge queueOverdue':undefined} dateTime={item.due_date}>{new Date(item.due_date+'T12:00:00').toLocaleDateString(locale)}</time>}
          {item.shared_at&&<time dateTime={item.shared_at}>{t('נשלחה','Shared')} · {dateTime(item.shared_at)}</time>}
          {item.job_id?<button type="button" onClick={()=>{
            if(item.job_id)open({jobId:item.job_id,recordId:item.record_id,manual:item.manual});
          }}>{t('פתיחת כרטיס','Open applicant')}</button>:cap.can('tasks.manage')&&<button type="button" disabled={busy} onClick={()=>void completeTask(item.record_id)}>{t('השלמת משימה','Complete task')}</button>}
        </article>)}
        {!followup.data.items.length&&<p className="queueEmpty">{followupEmpty[activeTab]}</p>}
        {followupPages>1&&<div className="orgPagination">
          <button disabled={followup.data.page===0} onClick={()=>setFollowupPage(followup.data!.page-1)}>{t('הקודם','Previous')}</button>
          <span aria-live="polite">{followup.data.page+1} / {followupPages}</span>
          <button disabled={followup.data.page+1>=followupPages} onClick={()=>setFollowupPage(followup.data!.page+1)}>{t('הבא','Next')}</button>
        </div>}
      </div>:<p className="queueEmpty" role="status">{t('טעינת המעקב נכשלה.','Unable to load follow-ups.')} <button onClick={()=>setFollowupRequest(value=>value+1)}>{t('ניסיון נוסף','Retry')}</button></p>)}
      {!loading&&activeTab==='attention'&&<>
        {attention.slice(0,12).map(item=><article className="orgWorkRow workflowQueueRow" key={item.kind+item.id}>
          <div><b dir="auto">{item.text}</b>{item.context&&<small dir="auto">{item.context}</small>}</div>
          <span className="badge workflowStatus" data-stage={item.kind}>{attentionLabels[item.kind]}</span>
          <small>{item.time?dateTime(item.detail):new Date(item.detail+'T12:00:00').toLocaleDateString(locale)}{item.owner&&' · '+item.owner}</small>
          <button onClick={item.run}>{item.label}</button>
        </article>)}
        {(!followupReady||followup?.data===null)&&<p role="status" className="queueEmpty">{!followupReady?t('טוען פעולות המשך…','Loading follow-ups…'):t('פעולות ההמשך לא נטענו.','Follow-ups could not be loaded.')}</p>}
        {queueError&&<p className="queueEmpty" role="status">{t('חלק מהתור לא זמין כרגע.','Part of the queue is currently unavailable.')} <button onClick={()=>setReload(value=>value+1)}>{t('ניסיון נוסף','Retry')}</button></p>}
        {!attention.length&&!queueError&&followupReady&&!!followup?.data&&<p className="queueEmpty">{t('אין כרגע פריטים שדורשים טיפול.','Nothing needs your attention right now.')}</p>}
        {attention.length>12&&<p className="queueEmpty">{t('פריטים נוספים מופיעים בתורים לפי סוג.','More items are available in the individual queues.')}</p>}
      </>}
      {!loading&&activeTab==='tasks'&&<>{tasks.map(task=><article className="orgWorkRow" key={task.id}>
        <input type="checkbox" aria-label={t('השלמת משימה','Complete task')} disabled={busy||!cap.can('tasks.manage')}
          onChange={()=>void completeTask(task.id)}/>
        <b dir="auto">{task.title}</b>{task.due_date&&task.due_date<today&&<span className="badge queueOverdue">{t('עבר המועד','Overdue')}</span>}
        <small>{task.due_date?new Date(task.due_date+'T12:00:00').toLocaleDateString(locale):t('ללא מועד','No due date')}</small>
      </article>)}{!tasks.length&&<p className="queueEmpty">{t('אין משימות פתוחות.','No open tasks.')}</p>}</>}
      {!loading&&activeTab==='interviews'&&<>{interviews.map(item=><article className="orgWorkRow" key={item.id}>
        <UiIcon name="interviews"/><b>{dateTime(item.starts_at)}</b><span dir="auto">{item.notes||t('ראיון מתוכנן','Scheduled interview')}</span>
        <button onClick={()=>open(item.target)}>{openLabel}</button>
      </article>)}{!interviews.length&&<p className="queueEmpty">{t('אין ראיונות קרובים.','No upcoming interviews.')}</p>}</>}
      {!loading&&activeTab==='applications'&&<>{pageApplications.map(item=><article className="orgWorkRow" key={item.id}>
        <UiIcon name="jobs"/><div><b dir="auto">{item.guest_email||applicantNames[item.candidate_id??'']||t('מועמדות חדשה','New application')}</b><small dir="auto">{item.job?.title}</small></div><small>{dateTime(item.created_at)}</small>
        <button onClick={()=>open({jobId:item.job!.id,recordId:item.id})}>{t('פתיחת מועמדות','Open application')}</button>
      </article>)}{!newApplications.length&&<p className="queueEmpty">{t('אין מועמדויות חדשות.','No new applications.')}</p>}
      {pageCount>1&&<div className="orgPagination">
        <button disabled={visiblePage===0} onClick={()=>setApplicationPage(visiblePage-1)}>{t('הקודם','Previous')}</button>
        <span aria-live="polite">{visiblePage+1} / {pageCount}</span>
        <button disabled={visiblePage+1===pageCount} onClick={()=>setApplicationPage(visiblePage+1)}>{t('הבא','Next')}</button>
      </div>}</>}
      {!loading&&(activeTab==='approval'||activeTab==='client_feedback')&&<>
        {(activeTab==='approval'?approvals:feedback).map(item=><article className="orgWorkRow" key={item.event_id}>
          <UiIcon name={item.kind==='approval'?'mine':'chat'}/><div><b dir="auto">{item.candidate_name}</b><small dir="auto">{item.job_title}</small></div><small>{dateTime(item.occurred_at)}</small>
          <button onClick={()=>open({jobId:item.job_id,recordId:item.record_id,manual:true})}>{item.kind==='approval'?t('בדיקת בקשה','Review request'):t('פתיחת משוב','Open feedback')}</button>
          {item.kind==='client_feedback'&&<button disabled={busy} onClick={()=>void update(()=>db!.from('notifications').update({read_at:new Date().toISOString()}).eq('user_id',userId).eq('id',item.event_id))}>{t('סימון כנקרא','Mark as read')}</button>}
        </article>)}
        {queueError?<p className="queueEmpty" role="status">{t('לא ניתן היה לטעון את התור.','The queue could not be loaded.')} <button onClick={()=>setReload(value=>value+1)}>{t('ניסיון נוסף','Retry')}</button></p>:
          !(activeTab==='approval'?approvals:feedback).length&&<p className="queueEmpty">{activeTab==='approval'?t('אין בקשות אישור שממתינות לטיפולך.','No approval requests need your review.'):t('אין משוב חדש בתור.','No new feedback in the queue.')}</p>}
        {activeTab==='client_feedback'&&<button className="queueMore" onClick={()=>onNavigate('notifications')}>{t('לכל ההתראות','All notifications')}</button>}
      </>}
    </section>
    {!interviewsOnly&&<div className="recruitmentQueueCards" aria-label={t('תורי עבודה','Work queues')}>
      {tabs.filter(item=>item.id!=='attention'&&item.id!=='interviews').map(item=><button type="button" key={item.id}
        aria-pressed={activeTab===item.id} aria-controls="recruitment-work-items" onClick={()=>chooseTab(item.id)}>
        <UiIcon name={item.icon} size={19}/>
        <strong>{loading||(isFollowupBucket(item.id)&&!followupReady&&!followup?.data)?'…':item.count??'—'}</strong>
        <span>{item.label}</span>
      </button>)}
    </div>}
    {!interviewsOnly&&onCandidateSearch&&<form role="search" className="orgCandidateQuickSearch"
      aria-label={t('חיפוש במאגר מועמדים','Search candidate pool')}
      onSubmit={event=>{event.preventDefault();onCandidateSearch({term:candidateTerm,scope:candidateScope,openFilters:false});}}>
      <input type="search" dir="auto" maxLength={120} value={candidateTerm}
        aria-label={t('מונח לחיפוש מועמדים','Candidate search term')}
        placeholder={t('חיפוש במאגר הארגון','Search organization pool')} onChange={event=>setCandidateTerm(event.target.value)}/>
      <select value={candidateScope} onChange={event=>setCandidateScope(event.target.value as CandidateSearchScope)}
        aria-label={t('חיפוש לפי','Search by')}>
        <option value="experience_query">{t('ניסיון תעסוקתי','Work experience')}</option>
        <option value="company">{t('חברה','Employer')}</option>
        <option value="previous_role">{t('תפקיד קודם','Previous role')}</option>
        <option value="skill">{t('כישור','Skill')}</option>
        <option value="query">{t('שם או פרטי קשר','Name or contact details')}</option>
      </select>
      <button className="gradientButton" type="submit">{t('חפש','Search')}</button>
      <button type="button" onClick={()=>onCandidateSearch({term:candidateTerm,scope:candidateScope,openFilters:true})}>
        {t('מסננים','Filters')}
      </button>
    </form>}
    {!interviewsOnly&&<nav className="orgQuickLinks" aria-label={t('גישה מהירה','Quick access')}>
      {agency?<><button onClick={()=>onNavigate('org-candidates')}>{t('מאגר מועמדים','Candidate pool')}</button>
        {cap.can('jobs.manage')&&<button onClick={()=>onNavigate('org-clients')}>{t('ניהול לקוחות','Manage clients')}</button>}</>:
        <button onClick={()=>onNavigate('org-jobs')}>{t('מעבר למשרות ולהקצאת מועמדויות','Jobs and application assignment')}</button>}
      <button onClick={()=>onNavigate('org-interviews')}>{t('לוח ראיונות ומשימות','Interviews and tasks')}</button>
    </nav>}
  </section>;
}
