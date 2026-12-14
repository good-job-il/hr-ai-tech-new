'use client';

import {useEffect,useState} from 'react';
import {db} from '../lib/supabase';
import {readCv} from '../lib/cv-client';
import type {CandidateCardContext} from '../lib/candidate-card-context';
import {findCandidateCv} from '../lib/candidate-overview-cv.mjs';
import type {HiringTarget} from '../lib/recruitment-context';
import {activityTitle,type ActivityRow} from './candidate-activity';
import type {PoolCandidate} from './candidate-pool-presentation';
import CvDocumentViewer from './cv-document-viewer';
import {statusText} from './models';
import './candidate-overview.css';

type Referral = {
  source:'native'|'civi'; occurred_at:string; job:string; client:string;
  stage:string|null; job_id:string|null; placement_id:string|null;
  author:string; body:string; feedback:'pending'|'received'|null;
};
type NextAction = {
  title:string; due_date:string|null; coordinator:string|null; assigned_to_me:boolean|null;
  job:string; job_id:string; placement_id:string;
};
type Overview = {
  cv:{id:string;label:string}|null; referral:Referral|null; next_action:NextAction|null;
  recent:Pick<ActivityRow,'id'|'kind'|'title'|'occurred_at'|'job_label'>[];
};
type Props = {
  org:string; candidate:PoolCandidate; profile:CandidateCardContext|null; lang:'he'|'en'; revision?:number;
  onDocuments:()=>void; onHistory:()=>void; onOpen:(target:HiringTarget)=>void;
};

export default function CandidateOverview({org,candidate,profile,lang,onDocuments,onHistory,onOpen,revision=0}:Props){
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const [data,setData]=useState<Overview|null>(null);
  const [locatedCv,setLocatedCv]=useState<{id:string;label:string}|null>(null);
  const [checkingCv,setCheckingCv]=useState(false);
  const [cvCheckFailed,setCvCheckFailed]=useState(false);
  const [failed,setFailed]=useState(false);
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    async function load(){
      setFailed(false);
      if(!db){setFailed(true);return;}
      try{
        const result=await db.rpc('candidate_card_overview',{org,candidate:candidate.id}).abortSignal(controller.signal);
        if(controller.signal.aborted)return;
        if(result.error||!result.data)setFailed(true);
        else setData(result.data as Overview);
      }catch{if(!controller.signal.aborted)setFailed(true);}
    }
    void load();
    return()=>controller.abort();
  },[org,candidate.id,attempt,revision]);

  const loaded=!!data;
  const namedCv=data?.cv?.id;
  const {id,full_name,email,phone}=candidate;
  useEffect(()=>{
    if(!loaded||namedCv||!db)return;
    const controller=new AbortController();
    const signal=controller.signal;
    const pageSize=24;
    async function checkDocuments(){
      setCheckingCv(true);
      setCvCheckFailed(false);
      try{
        for(let start=0;!signal.aborted;start+=pageSize){
          const result=await db!.from('candidate_documents').select('id,label')
            .eq('organization_id',org).eq('candidate_id',id)
            .order('created_at',{ascending:false}).order('id',{ascending:false})
            .range(start,start+pageSize-1).abortSignal(signal);
          if(signal.aborted)return;
          if(result.error)throw result.error;
          const document=await findCandidateCv(result.data??[],{full_name,email,phone},async(document:string,signal:AbortSignal)=>{
            const blob=await readCv({kind:'organization',document},signal);
            if(signal.aborted)return {};
            if(blob.type==='application/pdf'){
              const {readCvFields}=await import('../lib/cv-pdf');
              return (await readCvFields(new File([blob],'candidate-document.pdf',{type:blob.type}),signal,()=>{})).fields;
            }
            const [{organizationDocumentText},{parseCvText}]=await Promise.all([
              import('../lib/organization-document-preview'),import('../lib/cv-autofill.mjs'),
            ]);
            return parseCvText(await organizationDocumentText(blob));
          },signal);
          if(signal.aborted)return;
          if(document||!result.data||result.data.length<pageSize){setLocatedCv(document);return;}
        }
      }catch{if(!signal.aborted)setCvCheckFailed(true);}
      finally{if(!signal.aborted)setCheckingCv(false);}
    }
    void checkDocuments();
    return()=>controller.abort();
  },[loaded,namedCv,org,id,full_name,email,phone,attempt]);

  const locale=lang==='he'?'he-IL':'en-GB';
  const date=(value:string,withTime=false)=>new Intl.DateTimeFormat(locale,{
    dateStyle:'medium',...(withTime?{timeStyle:'short'}:{}),timeZone:'Asia/Jerusalem',
  }).format(new Date(value.length===10?value+'T12:00:00Z':value));
  const next=data?.next_action;
  const referral=data?.referral;
  const cv=data?.cv??locatedCv;
  const years=profile?.experience_years??candidate.experience_years;
  const context=[
    profile?.city||candidate.city,
    typeof years==='number'&&years>0?t(years===1?'שנת ניסיון אחת':`${years} שנות ניסיון`,`${years} ${years===1?'year':'years'} of experience`):null,
  ].filter(Boolean).join(' · ');

  return <section className="candidateOverview" aria-label={t('סקירת מועמד','Candidate overview')} aria-busy={!data&&!failed}>
    {context&&<p className="candidateOverviewContext" dir="auto">{context}</p>}
    {failed?<div className="candidateOverviewPanel">
      <p role="alert">{t('לא ניתן לטעון את סקירת המועמד.','Unable to load the candidate overview.')}</p>
      <button type="button" onClick={()=>setAttempt(value=>value+1)}>{t('ניסיון נוסף','Retry')}</button>
    </div>:!data?<p role="status">{t('טוען סקירה…','Loading overview…')}</p>:<>
      <div className="candidateOverviewGrid">
        <div className="candidateOverviewPanel candidateOverviewWork">
          <section className="candidateOverviewNext">
            <h3>{t('הפעולה הבאה','Next action')}</h3>
            {next?<><strong dir="auto">{next.title}</strong>
              <p className="candidateOverviewMetadata">
                {next.due_date?<time dateTime={next.due_date}>{date(next.due_date)}</time>:<span>{t('ללא מועד יעד','No due date')}</span>}
                <span>{next.assigned_to_me?t('באחריותי','Assigned to me'):next.coordinator?<bdi>{next.coordinator}</bdi>:t('אחראי לא צוין','Coordinator not shown')}</span>
              </p>
              <details><summary>{t('פתיחת משימה','Open task')}</summary>
                <p dir="auto">{next.job}</p>
                <button type="button" onClick={()=>onOpen({jobId:next.job_id,recordId:next.placement_id,manual:true})}>{t('פתיחת התהליך במשרה','Open recruitment process')}</button>
              </details>
            </>:<p className="muted">{t('אין פעולת המשך פתוחה.','No open follow-up action.')}</p>}
          </section>
          <section className="candidateOverviewReferral">
            <header className="candidateOverviewHeading">
              <h3>{t('הפניה אחרונה','Last referral')}</h3>
              {referral&&<span className="badge">{referral.source==='civi'?t('הפניה היסטורית · Civi','Historical · Civi'):
                referral.feedback==='pending'?t('ממתין למשוב','Awaiting feedback'):
                referral.feedback==='received'?t('התקבל משוב','Feedback received'):t('נשלחה ללקוח','Sent to client')}</span>}
            </header>
            {referral?<><strong dir="auto">{[referral.job,referral.client].filter(Boolean).join(' · ')||t('הפניה למשרה','Job referral')}</strong>
              <time className="muted" dateTime={referral.occurred_at}>{date(referral.occurred_at,true)}</time>
              <details><summary>{t('פרטי ההפניה','Referral details')}</summary>
                {referral.stage&&statusText[referral.stage]&&<p>{statusText[referral.stage][lang==='he'?0:1]}</p>}
                {referral.author&&<p dir="auto">{referral.author}</p>}
                {referral.body&&<p className="prewrap" dir="auto">{referral.body}</p>}
                {referral.job_id&&referral.placement_id&&<button type="button" onClick={()=>onOpen({jobId:referral.job_id!,recordId:referral.placement_id!,manual:true})}>{t('פתיחת התהליך במשרה','Open recruitment process')}</button>}
              </details>
            </>:<p className="muted">{t('אין הפניות להצגה.','No referrals to display.')}</p>}
          </section>
        </div>
        <section className="candidateOverviewPanel candidateOverviewCv">
          <header className="candidateOverviewHeading">
            <h3>{t('קורות חיים','CV')}</h3>
            <button type="button" onClick={onDocuments}>{t('כל המסמכים','All documents')}</button>
          </header>
          <div className="candidateOverviewCvBody">
            {(profile?.latest_role_title||profile?.latest_role_details)&&<div className="candidateOverviewExperience">
              <h4>{t('תפקיד אחרון','Latest role')}</h4>
              {profile.latest_role_title&&<strong dir="auto">{profile.latest_role_title}</strong>}
              {profile.latest_role_details&&<p className="prewrap" dir="auto">{profile.latest_role_details}</p>}
            </div>}
            {cv?<CvDocumentViewer key={cv.id} source={{kind:'organization',document:cv.id}} label={cv.label} lang={lang}/>:
              checkingCv?<p role="status">{t('בודק את קובצי המועמד לאיתור קורות חיים…','Identifying the CV among candidate documents…')}</p>:
              cvCheckFailed?<p role="status">{t('לא ניתן לבדוק את המסמכים כרגע.','Unable to check the documents right now.')}</p>:
              <p className="muted">{t('לא זוהה קובץ קורות חיים. אפשר לבדוק את המסמכים בכרטיס.','No CV was identified. Check the candidate’s documents.')}</p>}
            <details className="candidateOverviewSkills">
              <summary>{t('רישיונות וכישורים','Licenses and skills')}</summary>
              <dl>
                <div><dt>{t('רישיון נהיגה','Driving license')}</dt><dd dir="auto">{profile?.driving_license?.trim()||t('לא צוין','Not specified')}</dd></div>
                <div><dt>{t('כישורים','Skills')}</dt><dd className="prewrap" dir="auto">{profile?.skills?.trim()||t('טרם הוזנו כישורים','No skills recorded')}</dd></div>
              </dl>
            </details>
          </div>
        </section>
      </div>
      <section className="candidateOverviewPanel candidateOverviewRecent">
        <header className="candidateOverviewHeading">
          <h3>{t('פעילות אחרונה','Recent activity')}</h3>
          <button type="button" onClick={onHistory}>{t('כל הפעילות','All activity')}</button>
        </header>
        {data.recent.length?<ul>{data.recent.map(row=><li key={row.id}>
          <time className="muted" dateTime={row.occurred_at}>{date(row.occurred_at)}</time>
          <span dir="auto">{activityTitle(row,lang==='he')}{row.job_label&&' · '+row.job_label}</span>
        </li>)}</ul>:<p className="muted">{t('אין פעילות להצגה.','No activity to display.')}</p>}
      </section>
    </>}
  </section>;
}
