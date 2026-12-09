'use client';

import {useEffect,useRef,useState,type FormEvent} from 'react';
import {db} from '../lib/supabase';
import {employerPoolPageSizes,employerPoolPeriods,employmentScopes,resolveSavedPoolFilters,savedEmployerPoolFilters} from '../lib/employer-pool-results.mjs';
import {candidateSearchStatuses,candidateStatusLabel,useCandidateStatusNames} from './candidate-search-status';
import {candidatePoolScope} from '../lib/candidate-pool-scope.mjs';

type Saved={id:string;name:string;filters:Record<string,string>;last_checked_at:string;notify_new:boolean};

export type SavedSearchOwner = {org:string;kind:string;userId:string};

export function SaveCandidateSearchForm({owner,lang,filters,onSaved,employer=false}:{
  owner:SavedSearchOwner;lang:'he'|'en';filters:Record<string,string>;onSaved:()=>void;employer?:boolean;
}) {
  const he=lang==='he';
  const [name,setName]=useState('');
  const [notify,setNotify]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  return <form onSubmit={async event=>{
    event.preventDefault();
    if (!name.trim() || busy || !db) return;
    setBusy(true);
    setError(false);
    try {
      const result=await db.from('candidate_saved_filters').insert({
        organization_id:owner.org,user_id:owner.userId,name:name.trim(),filters,notify_new:notify,
      });
      if(result.error) throw result.error;
      setName('');
      setNotify(false);
      onSaved();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }}>
    <label>{he?'שם החיפוש':'Search name'}
      <input required value={name} maxLength={120} onChange={event=>setName(event.target.value)}/>
    </label>
    {employer&&<label className="orgIncompleteFilter">
      <input type="checkbox" checked={notify} onChange={event=>setNotify(event.target.checked)}/>
      <span>{he?'התראה פנימית כשיש התאמות חדשות':'In-app alert for new matches'}</span>
    </label>}
    <button className={employer?'gradientButton':undefined} disabled={busy||!name.trim()}>
      {employer ? (he?'שמירת החיפוש':'Save search') : (he?'שמירת הסינון הנוכחי':'Save current filters')}
    </button>
    {error&&<p role="alert">{he?'שמירת החיפוש נכשלה':'Unable to save search'}</p>}
  </form>;
}

function SavedEmployerSearchEditor({row,lang,org,submit,cancel}:{
  row:Saved;lang:'he'|'en';org:string;submit:(name:string,filters:Record<string,string>)=>Promise<boolean>;cancel:()=>void;
}) {
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  const title=useRef<HTMLInputElement>(null);
  useEffect(()=>{title.current?.focus()},[]);
  const current=row.filters;
  const {names} = useCandidateStatusNames(org,lang);
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    const text=(key:string)=>String(form.get(key)??'').trim();
    const name=text('name');
    const criteria={jobTitle:text('job_title'),city:text('city'),company:text('company'),searchStatus:text('status'),employmentScope:text('employment_scope')};
    const sort=text('sort');
    const filters=savedEmployerPoolFilters(criteria,{
      size:Number(text('size')),period:Number(text('period')),
      sort:sort==='relevance'&&!criteria.jobTitle?'default':sort,
    });
    const terms=Object.values(criteria);
    if(!name||!filters||!terms.some(Boolean)||terms.some(term=>/[%_\\]/u.test(term))||
      [criteria.city,criteria.company].some(term=>term.length===1)) {
      setError(true);
      return;
    }
    setError(false);
    setBusy(true);
    if(!await submit(name,filters))setBusy(false);
  }
  return <form className="savedEmployerSearchEditor" onSubmit={save}>
    <label>{t('שם החיפוש','Search name')}<input ref={title} name="name" required maxLength={120} defaultValue={row.name}/></label>
    <label>{t('תפקיד או מילות מפתח','Role or keywords')}<input name="job_title" maxLength={120} defaultValue={current.job_title}/></label>
    <label>{t('עיר מגורים','City of residence')}<input name="city" maxLength={100} defaultValue={current.city}/></label>
    <label>{t('מעסיק קודם','Previous employer')}<input name="company" maxLength={120} defaultValue={current.company}/></label>
    <label>{t('סטטוס חיפוש עבודה','Job search status')}<select name="status" defaultValue={current.status??''}>
      <option value="">{t('כל המצבים','Any status')}</option>
      {Object.keys(candidateSearchStatuses).map(code=><option key={code} value={code}>{candidateStatusLabel(code,lang,names)}</option>)}
    </select></label>
    <label>{t('היקף משרה רצוי','Preferred employment scope')}<select name="employment_scope" defaultValue={current.desired_employment_scope??''}>
      <option value="">{t('כל ההיקפים','Any scope')}</option>
      {Object.entries(employmentScopes).map(([code,label])=><option key={code} value={code}>{label[lang]}</option>)}
    </select></label>
    <label>{t('תקופת עדכון במקור','Updated at source')}<select name="period" defaultValue={current.source_rolling_days??'0'}>
      {employerPoolPeriods.map(days=><option key={days} value={days}>{days===0?t('כל התקופות','All time'):
        days===7?t('7 ימים אחרונים','Last 7 days'):t('30 ימים אחרונים','Last 30 days')}</option>)}
    </select></label>
    <label>{t('מיון','Sort')}<select name="sort" defaultValue={current.sort_by==='source_updated_at'?'recent':current.sort_by==='relevance'?'relevance':'default'}>
      <option value="default">{t('סדר ברירת מחדל','Default order')}</option>
      <option value="recent">{t('לפי עדכון אחרון במקור','Most recently updated at source')}</option>
      <option value="relevance">{t('לפי התאמה לתפקיד','Role relevance')}</option>
    </select></label>
    <label>{t('תוצאות לעמוד','Results per page')}<select name="size" defaultValue={current.page_size??'20'}>
      {employerPoolPageSizes.map(size=><option key={size}>{size}</option>)}
    </select></label>
    {error&&<p role="alert">{t('הזינו שם ולפחות מסנן אחד תקין.','Enter a name and at least one valid filter.')}</p>}
    <div className="orgToolbar">
      <button type="submit" className="gradientButton" disabled={busy}>{t('שמירת שינויים','Save changes')}</button>
      <button type="button" disabled={busy} onClick={cancel}>{t('ביטול','Cancel')}</button>
    </div>
  </form>;
}

export default function CandidateSavedFilters({org,kind,userId,lang,filters,onApply,initialOpen=false,employer=false,refreshKey=0,openRequest=0}:{
  org:string;kind:string;userId:string;lang:'he'|'en';filters?:Record<string,string>;onApply:(f:Record<string,string>)=>void;initialOpen?:boolean;employer?:boolean;refreshKey?:number;openRequest?:number;
}){
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const [rows,setRows]=useState<Saved[]>([]),[counts,setCounts]=useState<Record<string,number>>({});
  const [error,setError]=useState(''),[open,setOpen]=useState(initialOpen);
  const [editing,setEditing]=useState('');
  const [mutating,setMutating]=useState(false);
  const [notice,setNotice]=useState('');
  const summary=useRef<HTMLElement>(null);
  useEffect(()=>{
    if(!openRequest)return;
    setOpen(true);
    summary.current?.focus();
    summary.current?.scrollIntoView({block:'nearest'});
  },[openRequest]);
  const [revision,setRevision]=useState(0),[lastRefresh,setLastRefresh]=useState(0);
  useEffect(()=>{
    const timer=setInterval(()=>{if(document.visibilityState==='visible')setLastRefresh(value=>value+1)},300000);
    return()=>clearInterval(timer);
  },[]);
  useEffect(()=>{
    let alive=true;
    const controller=new AbortController();
    async function load(){
      let query=db!.from('candidate_saved_filters').select('id,name,filters,last_checked_at,notify_new')
        .eq('organization_id',org).eq('user_id',userId).order('created_at',{ascending:false});
      if(employer)query=query.contains('filters',{employer_pool_search:'true'});
      const result=await query.abortSignal(controller.signal);
      if(!alive)return;
      if(result.error){setError(t('טעינת החיפושים השמורים נכשלה','Unable to load saved searches'));return}
      setRows(result.data??[]);
      for(const row of result.data??[]){
        if(!alive)return;
        if(row.filters.saved_search_removed==='true'||(!open&&!row.notify_new))continue;
        const response=await db!.rpc('search_workspace_candidate_pool',{org,page:0,filters:{
          ...resolveSavedPoolFilters(row.filters),pool:candidatePoolScope(kind,row.filters.pool||'all'),created_after:row.last_checked_at,count_only:'true',
        }}).abortSignal(controller.signal);
        if(!alive)return;
        if(!response.error)setCounts(previous=>({...previous,[row.id]:Number(response.data.count)}));
      }
    }
    void load().catch(()=>{if(alive)setError(t('טעינת החיפושים השמורים נכשלה','Unable to load saved searches'))});
    return()=>{alive=false;controller.abort()};
  },[org,kind,userId,lang,open,revision,lastRefresh,employer,refreshKey]);
  async function update(row:Saved,fields:Partial<Pick<Saved,'name'|'filters'|'notify_new'|'last_checked_at'>>) {
    if(mutating||!db)return false;
    setMutating(true);
    setError('');
    setNotice('');
    try {
      let request=db.from('candidate_saved_filters').update(fields).eq('id',row.id)
        .eq('organization_id',org).eq('user_id',userId);
      if(fields.filters)request=request.eq('filters',JSON.stringify(row.filters));
      const response=await request.select('id').single();
      if(response.error)throw response.error;
      setRows(previous=>previous.map(item=>item.id===row.id?{...item,...fields}:item));
      if(fields.last_checked_at)setCounts(previous=>({...previous,[row.id]:0}));
      setRevision(value=>value+1);
      return true;
    } catch {
      setError(t('עדכון החיפוש נכשל','Unable to update saved search'));
      return false;
    } finally {
      setMutating(false);
    }
  }
  const activeRows=rows.filter(row=>row.filters.saved_search_removed!=='true');
  const removedRows=rows.filter(row=>row.filters.saved_search_removed==='true');
  const alerted=activeRows.filter(row=>row.notify_new&&(counts[row.id]??0)>0).length;
  async function setRemoved(row:Saved,removed:boolean) {
    if(await update(row,{filters:{...row.filters,saved_search_removed:String(removed)}})){
      setEditing('');
      setNotice(removed?t('החיפוש הוסר מהרשימה. אפשר לשחזר אותו.','Search removed. You can restore it.'):
        t('החיפוש שוחזר לרשימה.','Search restored.'));
    }
  }
  return <details id={employer?'employer-saved-searches':undefined} className="detailPanel candidateSavedSearches" open={open} onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary ref={summary}>{t('החיפושים השמורים שלי','My saved searches')}{alerted>0&&<span role="status" className="badge">
      {alerted} {t('חיפושים עם מועמדים חדשים','searches with new candidates')}
    </span>}</summary>
    {filters&&<SaveCandidateSearchForm owner={{org,kind,userId}} lang={lang} filters={filters}
      onSaved={()=>setRevision(value=>value+1)}/>}
    {activeRows.map(row=><article className="dataRow" key={row.id}>
      <button type="button" onClick={()=>onApply(employer ? row.filters : resolveSavedPoolFilters(row.filters))}>{row.name}</button>
      <button type="button" onClick={()=>onApply({...(employer ? row.filters : resolveSavedPoolFilters(row.filters)),created_after:row.last_checked_at})}>
        {t('חדשים בלבד','New only')}{counts[row.id]===undefined?'':(' · '+counts[row.id])}
      </button>
      <button type="button" disabled={mutating} onClick={()=>void update(row,{last_checked_at:new Date().toISOString()})}>
        {t('סימון כנבדק','Mark as checked')}
      </button>
      <label className="orgIncompleteFilter"><input type="checkbox" checked={row.notify_new} disabled={mutating} onChange={event=>void update(row,{notify_new:event.target.checked})}/>
        <span>{t('התראה במסך המועמדים','Alert on the candidates page')}</span>
      </label>
      {employer&&<>
        <button type="button" disabled={mutating} onClick={()=>{setError('');setNotice('');setEditing(row.id)}}>{t('עריכה','Edit')}</button>
        <button type="button" disabled={mutating} onClick={()=>void setRemoved(row,true)}>{t('הסרה','Remove')}</button>
        {editing===row.id&&<SavedEmployerSearchEditor row={row} lang={lang} org={org} cancel={()=>setEditing('')} submit={async(name,filters)=>{
          const changed=['company','city','job_title','source_rolling_days','status','desired_employment_scope'].some(key=>(row.filters[key]??'')!==(filters[key]??''));
          const success=await update(row,{name,filters,...(changed?{last_checked_at:new Date().toISOString()}:{})});
          if(success){setEditing('');setNotice(t('השינויים נשמרו.','Changes saved.'))}
          return success;
        }}/>}
      </>}
    </article>)}
    {employer&&removedRows.length>0&&<details className="removedEmployerSearches">
      <summary>{t('חיפושים שהוסרו','Removed searches')} · {removedRows.length}</summary>
      {removedRows.map(row=><div className="dataRow" key={row.id}>
        <span>{row.name}</span><button type="button" disabled={mutating} onClick={()=>void setRemoved(row,false)}>{t('שחזור','Restore')}</button>
      </div>)}
    </details>}
    {!activeRows.length&&<p>{t('טרם נשמרו חיפושים','No saved searches yet')}</p>}
    {notice&&<p role="status">{notice}</p>}
    {error&&<p role="alert">{error}</p>}
  </details>;
}
