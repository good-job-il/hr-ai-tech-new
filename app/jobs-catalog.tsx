'use client';
import LocationInput from './location-input';
import FieldPicker from './field-picker';
import RoleInput from './role-input';
import {careerLabel} from '../lib/career-taxonomy.mjs';
import {regions} from '../lib/israel-geography.mjs';
import {regionMatches} from '../lib/job-regions.mjs';
import RegionPicker from './region-picker';
import UiIcon from './ui-icon';
import JobMatchBadge from './job-match-badge';
import {CandidateRecommendationIntro,CandidateSkillQuestions,useCandidateJobRecommendations} from './candidate-job-recommendations';
import {useRolePreferences} from './candidate-role-preferences';
import {candidateRolePriority} from '../lib/candidate-role-priority.mjs';
import {compareCandidateRecommendations} from '../lib/candidate-recommendation-order.mjs';
import {useState,useEffect,useMemo,useRef} from 'react';
import './jobs-catalog.css';
import type {Job} from './models';import {terms,jobKey} from './models';
import {db} from '../lib/supabase';
import {matchesSearch} from '../lib/candidate-job-search.mjs';
import {SaveCandidateSearch} from './candidate-job-searches';
export default function JobsCatalog({jobs,loading,lang,onOpen,onSave,saved,onShare,heading,initialSearch,matches,onBrowse,canSaveSearch,candidateId,onEditProfile}:{candidateId?:string;onEditProfile?:()=>void;canSaveSearch?:boolean;onBrowse?:()=>void;matches?:React.ComponentProps<typeof JobMatchBadge>['matches'];initialSearch?:{query:string;location:string;region?:string;role?:string;category:string};heading?:string;jobs:Job[];loading:boolean;lang:'he'|'en';onOpen:(j:Job)=>void;onSave:(j:Job)=>void;saved:Set<string>;onShare:(j:Job)=>void}){
 const he=lang==='he',tr=(a:string,b:string)=>he?a:b;const [query,Q]=useState(''),[role,ROLE]=useState(''),[location,L]=useState(''),[region,G]=useState(''),[category,C]=useState(''),[type,T]=useState(''),[mode,M]=useState(''),[experience,E]=useState(''),[minSalary,S]=useState(''),[sortChoice,O]=useState(''),[view,V]=useState('list'),[page,Page]=useState(0);
 const roles=useRolePreferences(candidateId);
 const recommendationState=useCandidateJobRecommendations(candidateId);
 const recommendation=recommendationState?.data;
 const scores=useMemo(()=>Object.fromEntries((recommendation?.scores??[]).map(match=>[jobKey(match),match])),[recommendation]);
 const sort=sortChoice==='title'||sortChoice==='newest'?sortChoice:recommendation?'match':'newest';
 const displayedMatches=recommendation?scores:matches;
 useEffect(()=>{if(initialSearch){Q(initialSearch.query);ROLE(initialSearch.role??'');L(initialSearch.location);G(initialSearch.region??'');C(initialSearch.category)}},[initialSearch?.query,initialSearch?.role,initialSearch?.location,initialSearch?.region,initialSearch?.category]);
 useEffect(()=>{Page(0)},[query,role,location,region,category,type,mode,experience,minSalary,sort]);
 const [aliases,Aliases]=useState<{alias:string;category:{name_he:string;name_en:string}|null}[]>([]);useEffect(()=>{if(db)void db.from('role_aliases').select('alias,category:job_categories(name_he,name_en)').then(r=>{if(!r.error)Aliases((r.data??[]) as unknown as typeof aliases)})},[]);const expandedQuery=[query,...aliases.filter(a=>a.alias.toLowerCase()===query.trim().toLowerCase()).flatMap(a=>[a.category?.name_he??'',a.category?.name_en??''])].filter(Boolean);
 const [remoteMatches,RM]=useState<{query:string;ids:Set<string>}|null>(null);
 const [searchPending,SP]=useState(false),[searchError,SE]=useState(false);
 useEffect(()=>{
  let active=true;RM(null);SE(false);
  if(!query.trim()||!db){SP(false);return}
  SP(true);
  const timer=setTimeout(()=>{
   void db!.rpc('search_public_job_ids',{search:query.trim()}).then(r=>{
    if(!active)return;SP(false);
    if(r.error)SE(true);
    else RM({query,ids:new Set((r.data??[]).map((j:{id:string;external:boolean})=>(j.external?'external:':'job:')+j.id))});
   });
  },250);
  return()=>{active=false;clearTimeout(timer)};
 },[query]);
 const resultsHeading=useRef<HTMLDivElement>(null);
 const hasFilters=!!(query||role||location||region||category||type||mode||experience||minSalary);
 const clear=()=>{ROLE('');Q('');L('');G('');C('');T('');M('');E('');S('')};
 const filters={query,role,region,location,category};
 const cityJobs=useMemo(()=>jobs.filter(j=>regionMatches(j.location,region)),[jobs,region]);
 const keywordMatches=remoteMatches?.query===query?remoteMatches.ids:new Set<string>();
 const result=jobs.filter(j=>matchesSearch(j,filters,keywordMatches,expandedQuery)&&(!type||j.type===type)&&(!mode||j.work_mode===mode)&&(!experience||(j.experience_years!=null&&(experience==='0'?j.experience_years===0:experience==='1'?j.experience_years>0&&j.experience_years<=2:experience==='3'?j.experience_years>=3&&j.experience_years<=5:j.experience_years>5)))&&(!minSalary||(j.salary_max!=null&&j.salary_max>=Number(minSalary)))).sort((a,b)=>{
  if(sort==='title')return a.title.localeCompare(b.title,lang);
  const byDate=Date.parse(b.created_at??b.verified_at??'1970-01-01')-Date.parse(a.created_at??a.verified_at??'1970-01-01');
  if(sort!=='match')return byDate;
  const aScore=scores[jobKey(a)]?.percentage,bScore=scores[jobKey(b)]?.percentage;
  if(aScore==null||bScore==null)return compareCandidateRecommendations(aScore,bScore)||byDate;
  return candidateRolePriority(b.title,roles)-candidateRolePriority(a.title,roles)||compareCandidateRecommendations(aScore,bScore)||byDate;
 });
 const typeLabel=(s:string)=>s==='full-time'?tr('משרה מלאה','Full-time'):s==='part-time'?tr('משרה חלקית','Part-time'):s==='contract'?tr('חוזה','Contract'):tr('היקף לא נמסר','Type not provided');
 return <section id="positions" className="catalog"><div className="catalogTitle"><div><span className="eyebrow">hr-ai.tech / {tr('משרות','JOBS')}</span><h2>{heading??tr('משרות פתוחות','Open positions')} <span className="count">{loading?'…':jobs.length}</span></h2><p>{tr('מצא את ההזדמנות הבאה שלך','Find your next opportunity')}</p></div></div><form className="catalogJobSearch" onSubmit={event=>{
   event.preventDefault();
   resultsHeading.current?.focus({preventScroll:true});
   resultsHeading.current?.scrollIntoView({block:'start',behavior:'instant'});
 }}>
   <div className="catalogJobSearchMain"><label>{tr('תפקיד או מילת מפתח','Role or keyword')}<RoleInput jobs={jobs} field={category} lang={lang} value={query} onChange={v=>{Q(v);ROLE('')}} onSelect={(id,label)=>{Q(label);ROLE(id)}}/></label><label>{tr('אזור','Region')}<RegionPicker jobs={jobs} lang={lang} value={region} onChange={value=>{G(value);L('')}}/></label>
    <button type="submit" className="gradientButton">{tr('חיפוש משרות','Search jobs')}</button>
   </div>
   <details className="catalogMoreFilters">
    <summary>{tr('מסננים נוספים','More filters')}</summary>
    <div className="catalogFilterFields"><label>{tr('תחום','Field')}<FieldPicker jobs={jobs} lang={lang} value={category} onChange={v=>{C(v);Q('');ROLE('')}}/></label><label>{tr('עיר','City')}<LocationInput citiesOnly jobs={cityJobs} region={region} lang={lang} value={location} onChange={L}/></label><label>{tr('סוג משרה','Employment type')}<select value={type} onChange={e=>T(e.target.value)}><option value="">{tr('כל הסוגים','All types')}</option>{['full-time','part-time','contract'].map(x=><option key={x} value={x}>{typeLabel(x)}</option>)}</select></label><label className="workModeFilter">{tr('אופן העבודה','Work arrangement')}<select name="catalog-work-mode" value={mode} onChange={e=>M(e.target.value)}>{[['',tr('כל האפשרויות','All arrangements')],['onsite',tr('במשרד','Onsite')],['hybrid',tr('היברידי','Hybrid')],['remote',tr('מרחוק','Remote')]].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label><label>{tr('ניסיון נדרש','Required experience')}<select value={experience} onChange={e=>E(e.target.value)}><option value="">{tr('כל רמות הניסיון','All levels')}</option><option value="0">{tr('ללא ניסיון','Entry level')}</option><option value="1">{tr('1–2 שנים','1–2 years')}</option><option value="3">{tr('3–5 שנים','3–5 years')}</option><option value="5">{tr('מעל 5 שנים','Over 5 years')}</option></select></label><label>{tr('שכר מינימלי חודשי, ₪','Minimum monthly salary, ILS')}<input type="number" min="0" value={minSalary} onChange={e=>S(e.target.value)}/></label><p className="muted">{tr('סינון לפי ניסיון ושכר כולל רק משרות שבהן הפרט נמסר.','Experience and salary filters include only jobs with those details provided.')}</p>
    </div>
   </details>
 </form>
 {recommendation&&onEditProfile&&<CandidateRecommendationIntro profileReady={recommendation.profile_ready} lang={lang} onEditProfile={onEditProfile}/>}
 {recommendationState?.failed&&<p role="status">{tr('לא ניתן לטעון כרגע את דירוג ההתאמה.','Match ranking is temporarily unavailable.')}</p>}
 {canSaveSearch&&<SaveCandidateSearch filters={filters} lang={lang}/>}

 {hasFilters&&<div className="activeJobFilters"><strong>{tr('מסננים פעילים','Active filters')}</strong>{[
  ['field',tr('תחום','Field'),careerLabel(category,lang)], ['role',tr('תפקיד או מילת מפתח','Role or keyword'),role?careerLabel(role,lang):query],
  ['region',tr('אזור','Region'),regions.find(entry=>entry.key===region)?.[lang]??region], ['city',tr('עיר','City'),location], ['type',tr('סוג משרה','Employment type'),type?typeLabel(type):''],
  ['mode',tr('אופן העבודה','Work arrangement'),mode?({onsite:tr('במשרד','Onsite'),hybrid:tr('היברידי','Hybrid'),remote:tr('מרחוק','Remote')} as Record<string,string>)[mode]:''],
  ['experience',tr('ניסיון','Experience'),experience?({'0':tr('ללא ניסיון','No experience'),'1':'1–2','3':'3–5','5':tr('מעל 5 שנים','Over 5 years')} as Record<string,string>)[experience]||experience:''],
  ['salary',tr('שכר מינימלי','Minimum salary'),minSalary?'₪'+Number(minSalary).toLocaleString():''],
 ].filter(([, ,value])=>value).map(([key,label,value])=><span className="badge" key={key}>{label} · <bdi>{value}</bdi></span>)}<button type="button" onClick={clear}>{tr('ניקוי מסננים','Clear filters')}</button></div>}
 <div className="catalogLayout catalogJobLayout">
 <div className="catalogResults"><div className="catalogToolbar" ref={resultsHeading} tabIndex={-1}><span aria-live="polite">{loading||searchPending?tr('טוען…','Loading…'):`${result.length} ${tr('משרות בתוצאות','results')}`}</span><select aria-label={tr('מיון משרות','Sort jobs')} value={sort} onChange={e=>O(e.target.value)}>{recommendation&&<option value="match">{roles?.primary_role||roles?.additional_roles.length?tr('תפקידים מבוקשים ואחוז התאמה','Preferred roles and match percentage'):tr('אחוז התאמה, מהגבוה לנמוך','Match percentage, highest first')}</option>}<option value="newest">{tr('עודכנו לאחרונה','Recently updated')}</option><option value="title">{tr('לפי שם תפקיד','Position title')}</option></select><button aria-pressed={view==='list'} onClick={()=>V('list')}>{tr('רשימה','List')} ☰</button><button aria-pressed={view==='grid'} onClick={()=>V('grid')}>{tr('כרטיסים','Cards')} ▦</button></div>
 {searchError&&<p role="status">{tr('החיפוש המלא אינו זמין כרגע. מוצגות התאמות לכותרות ולתקצירים.','Full search is unavailable. Showing title and summary matches.')}</p>}<div className={'catalogCards '+view}>{!loading&&!result.length&&<div className="detailPanel"><h3>{onBrowse&&!jobs.length?tr('עדיין לא שמרת משרות','You haven’t saved any jobs yet'):hasFilters?tr('אין משרות התואמות לחיפוש','No matching positions'):tr('אין כרגע משרות להצגה','No positions to display')}</h3>{onBrowse&&!jobs.length?<button className="gradientButton" onClick={onBrowse}>{tr('חיפוש משרות','Find jobs')}</button>:hasFilters&&<button onClick={clear}>{tr('איפוס החיפוש','Reset search')}</button>}</div>}{result.slice(page*12,(page+1)*12).map(j=><article className="vacancyCard" key={jobKey(j)}><div className="vacancyHeading"><div className="companyTile">{j.organization?.name.slice(0,2)||'H'}</div><div><button className="jobTitleButton" onClick={()=>onOpen(j)}><h3 dir="auto">{j.title}</h3></button><p><bdi dir="auto">{j.organization?.name}</bdi></p></div></div><JobMatchBadge job={j} matches={displayedMatches} lang={lang} questions={recommendation&&onEditProfile&&<CandidateSkillQuestions skills={scores[jobKey(j)]?.missing??[]} lang={lang} onEditProfile={onEditProfile}/>}/><div className="vacancyMeta"><span>♧ <bdi dir="auto">{j.location||tr('מיקום לא נמסר','Location not provided')}</bdi></span><span>▣ {typeLabel(j.type)}</span>{j.work_mode&&<span>{({remote:tr('מרחוק','Remote'),hybrid:tr('היברידי','Hybrid'),onsite:tr('במשרד','Onsite')})[j.work_mode]}</span>}</div><p className="vacancySummary" dir="auto">{j.description.replace(/^[-\s]+/,'').slice(0,220)}{j.description.length>220?'…':''}</p><div className="detailTags">{terms(j).slice(0,5).map(s=><span key={s}>{s}</span>)}</div><div className="vacancyFooter"><button className="gradientButton" onClick={()=>onOpen(j)}>{tr('פרטי משרה והגשה','View role & apply')} ←</button><div><button aria-label={tr('שמירת משרה','Save job')} aria-pressed={saved.has(jobKey(j))} onClick={()=>onSave(j)}><UiIcon name="saved" size={18}/></button><button aria-label={tr('שיתוף משרה','Share job')} onClick={()=>onShare(j)}><UiIcon name="share" size={18}/></button></div></div></article>)}</div>{result.length>12&&<div className="catalogToolbar"><button disabled={page===0} onClick={()=>Page(p=>p-1)}>{tr('הקודם','Previous')}</button><span>{page+1} / {Math.ceil(result.length/12)}</span><button disabled={(page+1)*12>=result.length} onClick={()=>Page(p=>p+1)}>{tr('הבא','Next')}</button></div>}</div>
 <aside className="catalogSuggestions"><section className="detailPanel"><span className="eyebrow">✧ hr-ai.tech</span><h3>{tr('משרות נוספות לעיון','More positions to explore')}</h3><p className="muted">{tr('מתוך המשרות הפתוחות. ללא דירוג התאמה אישי.','From current openings. No personal match ranking.')}</p>{jobs.slice(0,3).map(j=><button className="suggestionRow" key={jobKey(j)} onClick={()=>onOpen(j)}><b dir="auto">{j.title}</b><small><bdi dir="auto">{j.location||tr('מיקום לא נמסר','Location not provided')}</bdi></small></button>)}</section><section className="detailPanel"><h3>{tr('הפרופיל שלך, הצעד הבא','Your profile, your next step')}</h3><p>{tr('עיין בדרישות, שמור משרות והגש מועמדות דרך hr-ai.tech.','Review requirements, save positions and apply through hr-ai.tech.')}</p></section></aside></div></section>;
}
