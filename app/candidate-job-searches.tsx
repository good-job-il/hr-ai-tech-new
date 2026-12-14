'use client';

import {useEffect,useState} from 'react';
import type {PublicSearch} from './public-discovery';
import type {Job} from './models';
import {loadRolePreferences,type RolePreferences} from './candidate-role-preferences';
import {candidateRolePriority} from '../lib/candidate-role-priority.mjs';
import {jobKey} from './models';
import {db} from '../lib/supabase';
import {loadPublicCatalog,invalidatePublicCatalog} from '../lib/public-catalog';
import {matchesSearch,savedSearchFilters} from '../lib/candidate-job-search.mjs';
import {careerLabel} from '../lib/career-taxonomy.mjs';
import {regions} from '../lib/israel-geography.mjs';

type Lang='he'|'en';
type Search={id:string;filters:PublicSearch;alerts_enabled:boolean};
type Alert={search_id:string;job_id:string;external:boolean;notified_at:string;read_at:string|null};
type Alias={alias:string;category:{name_he:string;name_en:string}|null};

async function matchingJobs(filters:PublicSearch,jobs:Job[],aliases:Alias[]) {
  const query=filters.query.trim();
  const terms=[query,...aliases.filter(row=>row.alias.toLowerCase()===query.toLowerCase())
    .flatMap(row=>[row.category?.name_he??'',row.category?.name_en??''])].filter(Boolean);
  const ids=new Set<string>();
  if(query&&!filters.role){
    const result=await db!.rpc('search_public_job_ids',{search:query});
    if(result.error)throw result.error;
    for(const row of result.data??[])ids.add(jobKey(row as Job));
  }
  return jobs.filter(job=>matchesSearch(job,filters,ids,terms));
}

async function loadAliases(){
  const result=await db!.from('role_aliases').select('alias,category:job_categories(name_he,name_en)');
  if(result.error)throw result.error;
  return (result.data??[]) as unknown as Alias[];
}

function jobIds(jobs:Job[]){
  return jobs.map(job=>({id:job.id,external:!!job.external}));
}

async function syncSavedSearches(rows:Search[]){
  const [{jobs:catalog},aliases]=await Promise.all([loadPublicCatalog(),loadAliases()]);
  await Promise.all(rows.filter(row=>row.alerts_enabled).map(async row=>{
    const matches=await matchingJobs(row.filters,catalog,aliases);
    const result=await db!.rpc('sync_candidate_job_search',{search_id:row.id,matches:jobIds(matches)});
    if(result.error)throw result.error;
  }));
  return catalog;
}

const searchesChanged='hh-job-searches-changed';

export function useCandidateSearchIndicator(userId:string|undefined,paused:boolean){
  const [state,setState]=useState({userId:'',count:0});
  useEffect(()=>{
    if(!userId||paused||!db)return;
    let current=true,loading=false;
    async function check(){
      if(loading||document.visibilityState==='hidden')return;
      loading=true;
      try{
        const list=await db!.from('candidate_job_searches').select('id,filters,alerts_enabled').eq('alerts_enabled',true).limit(20);
        if(list.error||!current)return;
        const searches=(list.data??[]) as Search[];
        if(!searches.length){setState({userId:userId!,count:0});return;}
        const catalog=await syncSavedSearches(searches);
        const results=await db!.from('candidate_job_search_matches').select('job_id,external')
          .not('notified_at','is',null).is('read_at',null).limit(250);
        if(results.error||!current)return;
        const visible=new Set(catalog.map(jobKey));
        const unread=new Set((results.data??[]).map((row:{job_id:string;external:boolean})=>jobKey({id:row.job_id,external:row.external})).filter((key:string)=>visible.has(key)));
        setState({userId:userId!,count:unread.size});
      }catch{
        // Keep the last observed unread count through a temporary outage.
      }finally{loading=false;}
    }
    void check();
    const timer=window.setInterval(check,120000);
    window.addEventListener('focus',check);
    window.addEventListener(searchesChanged,check);
    return()=>{current=false;window.clearInterval(timer);window.removeEventListener('focus',check);window.removeEventListener(searchesChanged,check);};
  },[userId,paused]);
  return state.userId===userId?state.count:0;
}

export function SaveCandidateSearch({filters,lang}:{filters:PublicSearch;lang:Lang}){
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [enable,setEnable]=useState(true);
  const tr=(he:string,en:string)=>lang==='he'?he:en;
  const clean=savedSearchFilters(filters);
  const hasFilter=Object.values(clean).some(Boolean);
  useEffect(()=>setMessage(''),[clean.query,clean.role,clean.location,clean.region,clean.category,enable,lang]);
  async function save(){
    if(!db||busy||!hasFilter)return;
    setBusy(true);
    setMessage('');
    try{
      const [{jobs},aliases]=await Promise.all([loadPublicCatalog(),loadAliases()]);
      const baseline=await matchingJobs(clean,jobs,aliases);
      const result=await db.rpc('save_candidate_job_search',{search_filters:clean,baseline:jobIds(baseline),enable_alerts:enable});
      if(result.error)throw result.error;
      window.dispatchEvent(new Event(searchesChanged));
      setMessage(tr('החיפוש נשמר. אפשר לנהל אותו במרכז ההתראות.','Search saved. Manage it in Notifications.'));
    }catch{setMessage(tr('שמירת החיפוש נכשלה. אפשר לנסות שוב.','Unable to save this search. Please try again.'));}
    finally{setBusy(false);}
  }
  if(!hasFilter)return null;
  return <div className="activeJobFilters">
    <button type="button" disabled={busy} onClick={()=>void save()}>{tr('שמירת חיפוש','Save search')}</button>
    <label><input type="checkbox" checked={enable} onChange={event=>setEnable(event.target.checked)}/>{tr('התראות באתר על התאמות חדשות','In-app alerts for new matches')}</label>
    <small>{tr('נשמרים תחום, תפקיד או מילת מפתח, אזור ועיר.','Saves field, role or keyword, region and city.')}</small>
    {message&&<span role="status">{message}</span>}
  </div>;
}

export function CandidateSearchAlerts({lang,onSearch,onJob}:{lang:Lang;onSearch:(search:PublicSearch)=>void;onJob:(job:Job)=>void}){
  const [searches,setSearches]=useState<Search[]>([]);
  const [alerts,setAlerts]=useState<Alert[]>([]);
  const [jobs,setJobs]=useState<Record<string,Job>>({});
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState(false);
  const [version,refresh]=useState(0);
  const [rolePreferences,setRolePreferences]=useState<RolePreferences|null>(null);
  const [changing,setChanging]=useState(false);
  const tr=(he:string,en:string)=>lang==='he'?he:en;
  useEffect(()=>{
    if(!db)return;
    let active=true;
    async function load(){
      setBusy(true);
      setError(false);
      try{
        const result=await db!.from('candidate_job_searches').select('id,filters,alerts_enabled').order('created_at',{ascending:false}).limit(20);
        if(result.error)throw result.error;
        const rows=(result.data??[]) as Search[];
        const preferences=await loadRolePreferences().catch(()=>null);
        if(!active)return;
        setSearches(rows);
        setRolePreferences(preferences);
        if(!rows.length){setAlerts([]);return;}
        const catalog=await syncSavedSearches(rows);
        if(!active)return;
        const notifications=await db!.from('candidate_job_search_matches')
          .select('search_id,job_id,external,notified_at,read_at').not('notified_at','is',null)
          .order('notified_at',{ascending:false}).limit(100);
        if(notifications.error)throw notifications.error;
        if(active){
          setJobs(Object.fromEntries(catalog.map(job=>[jobKey(job),job])));
          setAlerts(notifications.data??[]);
        }
      }catch{if(active)setError(true);}
      finally{if(active)setBusy(false);}
    }
    void load();
    return()=>{active=false;};
  },[version]);

  async function change(request:PromiseLike<{error:unknown}>){
    if(changing)return;
    setChanging(true);
    try{
      const result=await request;
      if(result.error)throw result.error;
      refresh(value=>value+1);
    }catch{setError(true);}
    finally{setChanging(false);}
  }

  const label=(search:PublicSearch)=>[
    search.role?careerLabel(search.role,lang):search.query,
    careerLabel(search.category,lang),
    regions.find(region=>region.key===search.region)?.[lang],search.location,
  ].filter(Boolean).join(' · ');

  return <section className="detailPanel">
    <div className="sectionHead">
      <h2>{tr('חיפושים שמורים','Saved searches')}</h2>
      <button type="button" disabled={busy||changing} onClick={()=>{invalidatePublicCatalog();refresh(value=>value+1);}}>{tr('בדיקת משרות חדשות','Check for new jobs')}</button>
    </div>
    {error&&<p role="alert">{tr('לא ניתן היה לעדכן את החיפושים. נסה שוב.','Unable to update saved searches. Please try again.')}</p>}
    {busy&&<p role="status">{tr('בודק חיפושים שמורים…','Checking saved searches…')}</p>}
    {!busy&&!error&&!searches.length&&<p>{tr('אפשר לשמור את המסננים מדף חיפוש המשרות.','Save filters from the jobs search page.')}</p>}
    {searches.map(row=><article className="dataRow" key={row.id}>
      <button type="button" onClick={()=>onSearch(row.filters)} dir="auto">{label(row.filters)}</button>
      <label><input type="checkbox" checked={row.alerts_enabled} disabled={changing} onChange={event=>void change(db!.from('candidate_job_searches').update({alerts_enabled:event.target.checked}).eq('id',row.id))}/>{tr('התראות באתר','In-app alerts')}</label>
      <button type="button" disabled={changing} onClick={()=>void change(db!.from('candidate_job_searches').delete().eq('id',row.id))}>{tr('הסרת חיפוש','Remove search')}</button>
    </article>)}
    {!!searches.length&&<h3>{tr('משרות חדשות שתאמו לחיפושים שלך','New jobs matching your searches')}</h3>}
    {[...alerts].sort((a,b)=>candidateRolePriority(jobs[jobKey({id:b.job_id,external:b.external})]?.title,rolePreferences)
      -candidateRolePriority(jobs[jobKey({id:a.job_id,external:a.external})]?.title,rolePreferences)).map(alert=>{
      const job=jobs[jobKey({id:alert.job_id,external:alert.external})];
      if(!job)return null;
      return <article className="dataRow" key={alert.search_id+':'+jobKey(job)}>
        <button type="button" dir="auto" onClick={()=>onJob(job)}>{job.title}</button>
        <small>{new Date(alert.notified_at).toLocaleDateString(lang==='he'?'he-IL':'en-US')}</small>
        {!alert.read_at&&<button type="button" disabled={changing} onClick={()=>void change(db!.from('candidate_job_search_matches').update({read_at:new Date().toISOString()}).eq('search_id',alert.search_id).eq('job_id',alert.job_id).eq('external',alert.external))}>{tr('סימון כנקרא','Mark as read')}</button>}
      </article>;
    })}
    {!busy&&!error&&!!searches.length&&!alerts.some(alert=>jobs[jobKey({id:alert.job_id,external:alert.external})])&&<p>{tr('אין כרגע התראות על משרות חדשות.','No new job alerts yet.')}</p>}
  </section>;
}
