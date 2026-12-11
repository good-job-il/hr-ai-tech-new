'use client';
import BrandIcon from './brand-icon';
import {organizationJobField,structureOrganizationJob} from '../lib/organization-job-content.mjs';
import {publicMonthlySalary} from '../lib/public-job-presentation.mjs';
import {verifiedJobConditions} from '../lib/verified-job-conditions.mjs';
import BrandWordmark from './brand-wordmark';
import UiIcon from './ui-icon';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import type {Job} from './models';
import {terms} from './models';import {CompanyProfile,CandidateExamples} from './company-profiles';
export type DetailJob={id?:string;organization_id?:string;source_id?:string;external?:boolean;organization?:{name:string}|null;title:string;location:string;type:string;description:string;responsibilities?:string;requirements?:string;benefits?:string;category?:string;work_mode?:string;experience_years?:number|null;salary_min?:number|null;salary_max?:number|null;verified_at?:string;_original?:{title?:string;description?:string}};
export default function JobDetail({job,lang='he',draft=false,onClose,application,saved,onSave,onShare,related=[],onOpen,match,responsiveness}:{match?:ReactNode;responsiveness?:ReactNode;job:DetailJob;lang?:'he'|'en';draft?:boolean;onClose?:()=>void;application?:ReactNode;saved?:boolean;onSave?:()=>void;onShare?:()=>void;related?:Job[];onOpen?:(j:Job)=>void}){
 const he=lang==='he';const [active,setActive]=useState('description');
 const closeButton=useRef<HTMLButtonElement>(null);
 useEffect(()=>closeButton.current?.focus({preventScroll:true}),[job.id]);
 const content=draft?job:structureOrganizationJob(job);
 const field=job.external||draft?job.category:organizationJobField(job,lang);
 const sections=[['description',he?'תיאור המשרה':'Overview',content.description],['responsibilities',he?'תחומי אחריות':'Responsibilities',content.responsibilities],['requirements',he?'דרישות התפקיד':'Requirements',content.requirements],['benefits',he?'מה מציעים בתפקיד':'Benefits',content.benefits]];
 const recipient=job.external?(he?'צוות hr-ai.tech · לא נשלח אוטומטית למעסיק':'hr-ai.tech team · not sent automatically to the employer'):job.organization?.name||(he?'צוות הגיוס במשרה':'The recruiting team for this job');
 const conditions=draft?null:verifiedJobConditions({...job,title:job._original?.title??job.title,description:job._original?.description??job.description});
 const salary=publicMonthlySalary(job);
 const averageSalary=salary?.kind==='average'||salary?.kind==='averageWithOvertime';
 const salaryLabel=salary?.kind==='averageWithOvertime'?(he?'שכר חודשי ממוצע כולל שעות נוספות':'Average monthly pay including overtime'):averageSalary?(he?'שכר חודשי ממוצע שפורסם':'Published average monthly pay'):(he?'שכר חודשי':'Monthly pay');
 const money=new Intl.NumberFormat(he?'he-IL':'en-IL',{currency:'ILS',style:'currency',maximumFractionDigits:2,minimumFractionDigits:0});
 const salaryValue=salary?.min!=null&&salary.max!=null?(salary.min===salary.max?money.format(salary.min):money.format(salary.min)+'–'+money.format(salary.max)):salary?.min!=null?(he?'מ־':'From ')+money.format(salary.min):salary?.max!=null?(he?'עד ':'Up to ')+money.format(salary.max):'';
 const conditionRows=conditions?[[he?'שעות ומשמרות':'Hours and shifts',conditions.schedule],[he?'הגעה והסעות':'Transport',conditions.transport]] as const:[];
 const missing=he?'לא נמסר בפרטי המשרה.':'Not provided in the job posting.';
 const type=({'full-time':he?'משרה מלאה':'Full-time','part-time':he?'משרה חלקית':'Part-time',contract:he?'חוזה':'Contract'} as Record<string,string>)[job.type]??(he?'היקף משרה לא נמסר':'Employment type not specified');
 const mode=({onsite:he?'במשרד':'Onsite',hybrid:he?'היברידי':'Hybrid',remote:he?'מרחוק':'Remote'} as Record<string,string>)[job.work_mode??''];
 return <div className="jobDetailPage" dir={he?'rtl':'ltr'}><div className="detailHeader"><a href="/" className="detailBrand"><BrandIcon/><BrandWordmark/></a>{draft&&<a href="/review">{he?'כל טיוטות המשרות':'All job drafts'} ←</a>}</div>
  <div className="detailBreadcrumb"><nav className="breadcrumbTrail" aria-label={he?'מיקום באתר':'Breadcrumb'}><bdi dir="ltr">hr-ai.tech</bdi><span aria-hidden="true">/</span><span>{he?'משרות':'Jobs'}</span><span aria-hidden="true">/</span><span>{he?'פרטי משרה':'Position details'}</span></nav>{onClose&&<button ref={closeButton} onClick={onClose}>{he?'חזרה למשרות':'Back to jobs'} ←</button>}</div>
  {draft&&<p className="draftBanner" role="status">{he?'תצוגת עריכה מקומית · המשרה לא פורסמה · נדרשת בדיקת תוכן':'Local editorial preview · Unpublished · Content review required'}</p>}
  <div className="detailLayout"><div className="detailMain">
   <section className="detailPanel detailHero"><span className="detailEyebrow">{he?'ההזדמנות הבאה שלך':'Your next opportunity'}</span><h1 dir="auto">{job.title}</h1><p className="detailEmployer" dir="auto">{job.organization?.name||(he?'פרטי התפקיד ומידע להגשה':'Position details and application information')}</p>
    <div className="detailMeta"><span>♧ <bdi dir="auto">{job.location||missing}</bdi></span><span>▣ {type}</span>{mode&&<span>◇ {mode}</span>}</div>{field&&<div className="detailTags"><span>{field}</span></div>}
    <div className="detailTags">{terms(job as Job).map(s=><span key={s}>{s}</span>)}</div><div className="detailFacts"><div><small>{salaryLabel}</small><strong>{salaryValue?<bdi>{averageSalary?(he?'כ־':'About '):''}{salaryValue}</bdi>:he?'לא נמסר':'Not provided'}</strong></div><div><small>{he?'ניסיון נדרש':'Experience'}</small><strong>{job.experience_years!=null?`${job.experience_years} ${he?'שנים':'years'}`:he?'לפי דרישות התפקיד':'See requirements'}</strong></div><div><small>{he?'מסלול הגשה':'Application route'}</small><strong dir="auto">{draft?'hr-ai.tech':recipient}</strong></div></div>
    {conditionRows.some(([,values])=>values)&&<section aria-label={he?'תנאי עבודה לפי המודעה':'Working conditions from the posting'}>
     <h2>{he?'תנאי עבודה במבט מהיר':'Working conditions at a glance'}</h2>
     <div className="detailFacts">{conditionRows.map(([label,values])=>values&&<div key={label}><small>{label}</small><strong dir="auto">{values[he?0:1]}</strong></div>)}</div>
    </section>}
    <a className="detailApply" href="#job-application">{draft?(he?'מידע על הגשת מועמדות':'Application information'):(he?'הגשת מועמדות לתפקיד':'Apply for this position')} ←</a><div className="detailSecondaryActions">{onSave&&<button aria-pressed={saved} onClick={onSave}><UiIcon name="saved"/> {he?(saved?'המשרה נשמרה':'שמירת משרה'):(saved?'Saved':'Save job')}</button>}{onShare&&<button onClick={onShare}><UiIcon name="share"/> {he?'שיתוף משרה':'Share position'}</button>}</div>
   </section>
   {responsiveness}
   <section className="detailPanel detailContents"><div role="tablist" aria-label={he?'תוכן המשרה':'Job content'} className="detailTabs">{sections.map(([key,label])=><button key={key} role="tab" id={`tab-${key}`} aria-selected={active===key} aria-controls={`panel-${key}`} onClick={()=>setActive(key!)}>{label}</button>)}</div>{sections.filter(([key])=>key===active).map(([key,label,body])=><div key={key} role="tabpanel" id={`panel-${key}`} aria-labelledby={`tab-${key}`} className="detailText"><h2>{label}</h2>{body?<div className="prewrap" dir="auto">{body}</div>:<p className="detailUnknown">{missing}</p>}</div>)}</section>
   <section className="detailPanel" id="job-application"><h2>{he?'הגשת מועמדות':'Application'}</h2>{application??<p>{he?'המשרה עדיין בהכנה. הגשה דרך hr-ai.tech אינה זמינה למשרה זו.':'This position is in preparation. Applications through hr-ai.tech are not available for this position.'}</p>}</section>
  <CompanyProfile orgId={job.organization_id} sourceId={job.source_id} lang={lang}/>{related.length>0&&<section className="detailPanel"><h2>{he?'משרות נוספות שעשויות לעניין אותך':'More positions to explore'}</h2>{related.map(j=><button key={j.id} className="suggestionRow" onClick={()=>onOpen?.(j)}><b dir="auto">{j.title}</b><small><bdi dir="auto">{j.location}</bdi></small></button>)}</section>}</div><aside className="detailSidebar">{job.id&&<CandidateExamples jobId={job.id} external={!!job.external} lang={lang}/>}<section className="detailPanel"><div className="detailSideIcon">✧</div><h2>{he?'ההתאמה שלך למשרה':'Your fit for this role'}</h2>{match??<p>{he?'היכנס כדי לראות התאמת כישורים לפרופיל שלך.':'Sign in to view skill coverage for your profile.'}</p>}<p className="detailUnknown">{he?'אפשר לעיין בדרישות ולהשוות לניסיון ולכישורים שלך.':'Review the requirements and compare them with your experience and skills.'}</p><button onClick={()=>setActive('requirements')}>{he?'לדרישות התפקיד':'View requirements'} ←</button></section><section className="detailPanel"><h2>{he?'פרטי המשרה':'Position summary'}</h2><dl><dt>{he?'מיקום':'Location'}</dt><dd><bdi dir="auto">{job.location||missing}</bdi></dd><dt>{he?'היקף':'Employment'}</dt><dd>{type}</dd>{job.verified_at&&<><dt>{he?'בדיקת מקור אחרונה':'Source last checked'}</dt><dd><bdi dir="ltr">{new Date(job.verified_at).toLocaleDateString(he?'he-IL':'en-US')}</bdi></dd></>}</dl></section></aside></div>
 </div>;
}
