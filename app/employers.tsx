'use client';

import {useState,type ReactNode} from 'react';
import type {Job} from './models';
import {localizeJob} from '../lib/localized-job.mjs';
import UiIcon from './ui-icon';
import {PublicCandidateSearch} from './public-candidate-search';
import {PublicTestimonials, PublicIntroVideo} from './approved-content';

const services = [
  {icon:'jobs', he:['פרסום משרות וקליטת הגשות','פרסמו משרה, קבלו הגשות וראו מאיזה מקור הגיעה כל מועמדות.'],
    en:['Job posting and applications','Post jobs, receive applications and see where each application came from.']},
  {icon:'search', he:['חיפוש מועמדים וקורות חיים','חפשו במאגר שהארגון מורשה לראות ועיינו בקורות חיים אנונימיים שאושרו לפרסום.'],
    en:['Candidate and resume search','Search the pool your organization can access and browse anonymous resumes approved for publication.']},
  {icon:'pipeline', he:['מעקב אחר תהליך הגיוס','נהלו שלבים, הפניות, הערות ומשובים בכרטיס המועמד.'],
    en:['Hiring pipeline','Track stages, referrals, notes and feedback on each candidate’s record.']},
  {icon:'interviews', he:['ראיונות ומשימות לצוות','תאמו ראיונות, חלקו אחריות ועקבו אחרי משימות פתוחות.'],
    en:['Interviews and team tasks','Schedule interviews, assign responsibility and track open tasks.']},
  {icon:'share', he:['חיבור האתר וייבוא מועמדים','חברו טופס מועמדים מהאתר שלכם או ייבאו מועמדים למאגר הארגוני.'],
    en:['Website forms and candidate imports','Connect your website’s candidate form or import candidates into your organization’s pool.']},
  {icon:'chart', he:['דוחות גיוס','עקבו אחרי מקורות הגשה, שלבים ופעילות גיוס.'],
    en:['Recruitment reports','Track application sources, stages and recruitment activity.']},
];

type Lang = 'he' | 'en';
type JobSearch = {name:string; jobs:Job[]; renderResults:(job:Job)=>ReactNode};

function EmployerJobSearch({lang,search,onPost}:{lang:Lang;search:JobSearch;onPost?:()=>void}){
  const he=lang==='he';
  const [jobId,setJobId]=useState('');
  const job=search.jobs.find(item=>item.id===jobId);
  return <section className="employerLanding employerWorkspace">
    <div className="employerHero employerSearchHero">
      <div className="employerSearchIntro">
        <h1>{he?'חיפוש מועמדים למשרה':'Find candidates for a job'}</h1>
        <p dir="auto">{search.name}</p>
        {search.jobs.length>0?<label className="employerJobPicker">
          {he?'בחירה מתוך המשרות שלי':'Choose from my jobs'}
          <select value={job?.id??''} onChange={event=>setJobId(event.target.value)}>
            <option value="">{he?'בחרו משרה':'Select a job'}</option>
            {search.jobs.map(item=><option dir="auto" value={item.id} key={item.id}>{localizeJob(item,lang).title}</option>)}
          </select>
        </label>:<p>{he?'אין משרות זמינות בארגון.':'There are no jobs available in this organization.'}</p>}
        <div className="employerSearchLinks employerWorkspaceLinks">
          {onPost&&<button type="button" className="outlineButton employerPostButton" onClick={onPost}>{he?'פרסום משרה':'Post a job'}</button>}
          <a className="employerPlansLink" href="/employers/pricing">{he?'מחירים ותוכניות':'Pricing and plans'}</a>
        </div>
      </div>
    </div>
    {job&&<div className="employerJobResults">{search.renderResults(job)}</div>}
    <details className="employerAnonymousSearch">
      <summary>{he?'חיפוש בקורות חיים אנונימיים':'Search anonymous resumes'}</summary>
      <PublicCandidateSearch lang={lang}/>
    </details>
  </section>;
}

export default function Employers({lang,onStart,onSignIn,onPost,search,loading}:{
  lang:Lang; onStart:()=>void; onSignIn?:()=>void; onPost?:()=>void; search?:JobSearch; loading:boolean;
}){
  const he=lang==='he';
  if(search)return <EmployerJobSearch lang={lang} search={search} onPost={onPost}/>;
  if(loading)return <p className="detailPanel" role="status">{he?'טוען את עמוד המעסיקים…':'Loading the employer page…'}</p>;
  return <section className="employerLanding">
    <div className="employerHero employerSearchHero">
      <div className="employerSearchIntro">
        <h1>{he?'מגייסים אנשים טובים.':'Hire great people.'}<br/><em>{he?'מנהלים גיוס חכם.':'Run a smarter hiring process.'}</em></h1>
        <p>{he?'פרסמו משרות, מצאו מועמדים ונהלו את כל תהליך הגיוס במקום אחד.':
          'Post jobs, find candidates and manage your entire hiring process in one place.'}</p>
        <div className="employerSearchLinks">
          <button type="button" className="gradientButton" onClick={onStart}>{he?'הרשמה למעסיקים':'Employer registration'}<UiIcon name="arrow-forward" size={17}/></button>
          {onSignIn&&<button type="button" className="outlineButton employerPostButton" onClick={onSignIn}>{he?'כניסה לחשבון מעסיק':'Sign in as an employer'}</button>}
          <a className="employerPlansLink" href="/employers/pricing">{he?'מחירים ותוכניות':'Pricing and plans'}</a>
        </div>
      </div>
    </div>
    <div className="employerServices">
      {services.map(service=><section key={service.icon}>
        <UiIcon name={service.icon} size={21}/>
        <h2>{service[lang][0]}</h2><p>{service[lang][1]}</p>
      </section>)}
    </div>
    <section className="employerTrial">
      <div><h2>{he?'30 ימי ניסיון במערכת הגיוס':'Try the hiring workspace for 30 days'}</h2>
        <p>{he?'כולל משרה אחת לפרסום ולעריכה. הפעלת הניסיון בתיאום עם צוות הפיילוט.':
          'Includes one job to post and edit. The pilot team coordinates trial activation.'}</p></div>
      <button className="gradientButton" type="button" onClick={onStart}>{he?'פתיחת סביבת גיוס':'Open a hiring workspace'}</button>
    </section>
    <PublicIntroVideo lang={lang}/><PublicTestimonials lang={lang}/>
  </section>;
}
