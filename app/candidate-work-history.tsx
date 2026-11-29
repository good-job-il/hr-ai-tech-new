'use client';

import {useEffect,useState} from 'react';
import {db} from '../lib/supabase';

export type WorkHistoryEntry = {
  id:string; company:string; industry:string; job_title:string;
  started_on:string; ended_on:string|null; duties:string;
};

export default function CandidateWorkHistory({candidate,lang,editable,onSaved}:{
  candidate:string;lang:'he'|'en';editable:boolean;onSaved:()=>void;
}) {
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const [entries,setEntries]=useState<WorkHistoryEntry[]>([]);
  const [editing,setEditing]=useState<WorkHistoryEntry|null>();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [version,setVersion]=useState(0);

  useEffect(()=>{
    let current=true;
    void db!.from('candidate_work_history').select('id,company,industry,job_title,started_on,ended_on,duties')
      .eq('candidate_id',candidate).order('started_on',{ascending:false}).then(result=>{
        if(!current)return;
        if(result.error)setError(t('טעינת היסטוריית העבודה נכשלה.','Could not load work history.'));
        else setEntries(result.data??[]);
      });
    return()=>{current=false;};
  },[candidate,lang,version]);

  return <section className="detailPanel candidateWorkHistory">
    <h3>{t('מקומות עבודה ותפקידים','Employers and roles')}</h3>
    {entries.map(entry=><article className="dataRow" key={entry.id}>
      <strong dir="auto">{entry.job_title} · {entry.company}</strong>
      <small dir="auto">{entry.started_on} – {entry.ended_on??t('כיום','Present')}{entry.industry?' · '+entry.industry:''}</small>
      {entry.duties&&<p dir="auto" className="prewrap">{entry.duties}</p>}
      {editable&&<button type="button" onClick={()=>setEditing(entry)}>{t('עריכת מקום עבודה','Edit employment')}</button>}
    </article>)}
    {editable&&editing===undefined&&<button type="button" onClick={()=>setEditing(null)}>{t('הוספת מקום עבודה','Add employment')}</button>}
    {editable&&editing!==undefined&&<form className="orgInlineForm" key={editing?.id??'new'} onSubmit={async event=>{
      event.preventDefault();
      if(busy)return;
      const form=new FormData(event.currentTarget);
      const value=(key:string)=>String(form.get(key)??'').trim();
      const fields={company:value('company'),industry:value('industry'),job_title:value('job_title'),started_on:value('started_on'),ended_on:value('ended_on')||null,duties:value('duties')};
      if(!fields.company||!fields.job_title||fields.ended_on&&fields.ended_on<fields.started_on){
        setError(t('בדקו את שם החברה, התפקיד ותאריכי העבודה.','Check the employer, role and employment dates.'));
        return;
      }
      setError('');setBusy(true);
      try {
        const result=editing
          ?await db!.from('candidate_work_history').update(fields).eq('candidate_id',candidate).eq('id',editing.id).select('id').single()
          :await db!.from('candidate_work_history').insert({...fields,candidate_id:candidate}).select('id').single();
        if(result.error){setError(t('שמירת מקום העבודה נכשלה.','Could not save employment.'));return;}
        setEditing(undefined);setVersion(current=>current+1);onSaved();
      } finally {setBusy(false);}
    }}>
      <label>{t('חברה','Employer')}<input name="company" required maxLength={160} defaultValue={editing?.company}/></label>
      <label>{t('ענף','Industry')}<input name="industry" maxLength={120} defaultValue={editing?.industry}/></label>
      <label>{t('תפקיד בפועל','Role held')}<input name="job_title" required maxLength={160} defaultValue={editing?.job_title}/></label>
      <label>{t('תחילת עבודה','Start date')}<input name="started_on" type="date" required defaultValue={editing?.started_on}/></label>
      <label>{t('סיום עבודה','End date')}<input name="ended_on" type="date" defaultValue={editing?.ended_on??''}/></label>
      <label>{t('תחומי אחריות וכלי עבודה','Responsibilities and tools')}<textarea name="duties" rows={3} maxLength={4000} defaultValue={editing?.duties}/></label>
      <div className="orgToolbar"><button disabled={busy}>{t('שמירה','Save')}</button><button type="button" disabled={busy} onClick={()=>{setEditing(undefined);setError('');}}>{t('ביטול','Cancel')}</button></div>
    </form>}
    {error&&<p role="alert">{error}</p>}
  </section>;
}
