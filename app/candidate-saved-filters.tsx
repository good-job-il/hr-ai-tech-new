'use client';

import {useEffect,useState} from 'react';
import {db} from '../lib/supabase';

type Saved={id:string;name:string;filters:Record<string,string>;job_id:string|null;watched:boolean};
type Changes={count:number;after:string;through:string};

export default function CandidateSavedFilters({org,userId,lang,filters,onApply,jobId,jobs,active}:{
  org:string;userId:string;lang:'he'|'en';filters:Record<string,string>;
  onApply:(filters:Record<string,string>,jobId?:string)=>void;
  jobId?:string;jobs:{id:string;title:string}[];active:boolean;
}){
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const [rows,setRows]=useState<Saved[]>([]);
  const [changes,setChanges]=useState<Record<string,Changes>>({});
  const [name,setName]=useState('');
  const [message,setMessage]=useState('');
  const [saving,setSaving]=useState(false);
  const [checking,setChecking]=useState('');
  const [version,setVersion]=useState(0);

  useEffect(()=>{
    if(!active)return;
    let current=true;
    void db!.from('candidate_saved_filters').select('id,name,filters,job_id,watched')
      .eq('organization_id',org).eq('user_id',userId).order('created_at',{ascending:false})
      .then(result=>{
        if(!current)return;
        if(result.error)setMessage(t('טעינת החיפושים השמורים נכשלה.','Unable to load saved searches.'));
        else setRows(result.data??[]);
      });
    return()=>{current=false;};
  },[org,userId,active,version]);

  useEffect(()=>{
    if(!active)return;
    let current=true;
    void (async()=>{
      for(const row of rows.filter(item=>item.watched)){
        if(!current)break;
        const result=await db!.rpc('recruiter_saved_search_activity',{saved:row.id});
        if(current&&!result.error&&result.data.count>0)setChanges(previous=>({...previous,[row.id]:result.data}));
      }
    })();
    return()=>{current=false;};
  },[active,rows]);

  return <div className="recruiterSavedSearches">
    <h3>{t('החיפושים השמורים שלי','My saved searches')}</h3>
    <form onSubmit={async event=>{
      event.preventDefault();
      if(saving||!name.trim())return;
      setSaving(true);setMessage('');
      try{
        const stored=Object.fromEntries(Object.entries(filters).filter(([key])=>!['created_after','created_through','shortlist_job'].includes(key)));
        const result=await db!.from('candidate_saved_filters').insert({
          organization_id:org,user_id:userId,name:name.trim(),filters:stored,job_id:jobId??null,
        });
        if(result.error)setMessage(t('שמירת החיפוש נכשלה.','Unable to save search.'));
        else{setName('');setVersion(current=>current+1);}
      }finally{setSaving(false);}
    }}>
      <label>{t('שם החיפוש','Search name')}<input required value={name} maxLength={120} onChange={event=>setName(event.target.value)}/></label>
      <button disabled={saving}>{t('שמירת הסינון הנוכחי','Save current filters')}</button>
    </form>
    {rows.map(row=>{
      const change=changes[row.id];
      const job=jobs.find(item=>item.id===row.job_id);
      return <article className="dataRow" key={row.id}>
        <div><strong dir="auto">{row.name}</strong>{job&&<small dir="auto"> · {job.title}</small>}</div>
        <div className="orgToolbar">
          <label><input type="checkbox" checked={row.watched} disabled={!!checking} onChange={async event=>{
            const watched=event.target.checked;
            setChecking(row.id);
            try{
              const result=await db!.from('candidate_saved_filters').update({watched}).eq('id',row.id).eq('user_id',userId);
              if(result.error)setMessage(t('שמירת המעקב נכשלה.','Could not save the watch setting.'));
              else setRows(previous=>previous.map(item=>item.id===row.id?{...item,watched}:item));
            }finally{setChecking('');}
          }}/>{t('התראה בפתיחת רשימת החיפושים','Notify when opening saved searches')}</label>
          <button type="button" onClick={()=>onApply(row.filters,job?.id)}>{t('פתיחת החיפוש','Open search')}</button>
          <button type="button" disabled={!!checking} onClick={async()=>{
            setChecking(row.id);setMessage('');
            try{
              const result=await db!.rpc('recruiter_saved_search_activity',{saved:row.id});
              if(result.error)setMessage(t('בדיקת ההתאמות נכשלה.','Could not check new matches.'));
              else setChanges(previous=>({...previous,[row.id]:result.data}));
            }finally{setChecking('');}
          }}>{t('בדיקת התאמות חדשות','Check new matches')}</button>
        </div>
        {change&&<div className="orgToolbar">
          <span role="status">{change.count} {t('מועמדים חדשים מאז הבדיקה','new candidates since last check')}</span>
          {change.count>0&&<button type="button" onClick={()=>onApply({...row.filters,created_after:change.after,created_through:change.through},job?.id)}>{t('הצגת חדשות בלבד','Show new matches only')}</button>}
          <button type="button" disabled={!!checking} onClick={async()=>{
            setChecking(row.id);
            try{
              const result=await db!.rpc('recruiter_saved_search_activity',{saved:row.id,seen_through:change.through});
              if(result.error)setMessage(t('סימון החיפוש נכשל.','Could not mark search as checked.'));
              else setChanges(previous=>Object.fromEntries(Object.entries(previous).filter(([id])=>id!==row.id)));
            }finally{setChecking('');}
          }}>{t('סימון כנבדק','Mark as checked')}</button>
        </div>}
      </article>;
    })}
    {!rows.length&&<p>{t('טרם נשמרו חיפושים','No saved searches yet')}</p>}
    {message&&<p role="status">{message}</p>}
  </div>;
}
