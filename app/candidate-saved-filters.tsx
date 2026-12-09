'use client';

import {useEffect,useState} from 'react';
import {db} from '../lib/supabase';
import {resolveSavedPoolFilters} from '../lib/employer-pool-results.mjs';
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

export default function CandidateSavedFilters({org,kind,userId,lang,filters,onApply,initialOpen=false,employer=false,refreshKey=0}:{
  org:string;kind:string;userId:string;lang:'he'|'en';filters?:Record<string,string>;onApply:(f:Record<string,string>)=>void;initialOpen?:boolean;employer?:boolean;refreshKey?:number;
}){
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const [rows,setRows]=useState<Saved[]>([]),[counts,setCounts]=useState<Record<string,number>>({});
  const [error,setError]=useState(''),[open,setOpen]=useState(initialOpen);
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
        if(!open&&!row.notify_new)continue;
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
  async function update(id:string,fields:{notify_new?:boolean;last_checked_at?:string}){
    const response=await db!.from('candidate_saved_filters').update(fields).eq('id',id).eq('organization_id',org).eq('user_id',userId);
    if(response.error)setError(t('עדכון החיפוש נכשל','Unable to update saved search'));
    else {
      if(fields.last_checked_at)setCounts(previous=>({...previous,[id]:0}));
      setRevision(value=>value+1);
    }
  }
  const alerted=rows.filter(row=>row.notify_new&&(counts[row.id]??0)>0).length;
  return <details className="detailPanel candidateSavedSearches" open={open} onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>{t('החיפושים השמורים שלי','My saved searches')}{alerted>0&&<span role="status" className="badge">
      {alerted} {t('חיפושים עם מועמדים חדשים','searches with new candidates')}
    </span>}</summary>
    {filters&&<SaveCandidateSearchForm owner={{org,kind,userId}} lang={lang} filters={filters}
      onSaved={()=>setRevision(value=>value+1)}/>}
    {rows.map(row=><article className="dataRow" key={row.id}>
      <button type="button" onClick={()=>onApply(employer ? row.filters : resolveSavedPoolFilters(row.filters))}>{row.name}</button>
      <button type="button" onClick={()=>onApply({...(employer ? row.filters : resolveSavedPoolFilters(row.filters)),created_after:row.last_checked_at})}>
        {t('חדשים בלבד','New only')}{counts[row.id]===undefined?'':(' · '+counts[row.id])}
      </button>
      <button type="button" onClick={()=>void update(row.id,{last_checked_at:new Date().toISOString()})}>
        {t('סימון כנבדק','Mark as checked')}
      </button>
      <label className="orgIncompleteFilter"><input type="checkbox" checked={row.notify_new} onChange={event=>void update(row.id,{notify_new:event.target.checked})}/>
        <span>{t('התראה במסך המועמדים','Alert on the candidates page')}</span>
      </label>
    </article>)}
    {!rows.length&&<p>{t('טרם נשמרו חיפושים','No saved searches yet')}</p>}
    {error&&<p role="status">{error}</p>}
  </details>;
}
