'use client';

import {useEffect,useState} from 'react';
import {db} from '../lib/supabase';

type Metrics={candidate_signups:number;candidate_verifications:number;organization_signups:number;unique_browsers:number;visitor_data_from:string|null};
const dateInIsrael=(date:Date)=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jerusalem'}).format(date);

export default function PlatformRegistrationMetrics({lang}:{lang:'he'|'en'}){
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const [range,setRange]=useState(()=>({from:dateInIsrael(new Date(Date.now()-29*86400000)),to:dateInIsrael(new Date())}));
  const [data,setData]=useState<Metrics|null>(null);
  const [error,setError]=useState(false);
  useEffect(()=>{
    if(!db||!range.from||!range.to||range.from>range.to)return;
    const controller=new AbortController();
    setData(null);setError(false);
    void db.rpc('platform_registration_metrics',{from_day:range.from,through_day:range.to}).abortSignal(controller.signal).then(result=>{
      if(controller.signal.aborted)return;
      setError(Boolean(result.error));
      setData(result.error?null:result.data);
    });
    return()=>controller.abort();
  },[range.from,range.to]);
  const visitorAvailable=Boolean(data?.visitor_data_from&&data.visitor_data_from<=range.to);
  const rows=[
    [t('מבקרים ייחודיים','Unique visitors'),visitorAvailable?data?.unique_browsers:null],
    [t('מועמדים שנרשמו','Candidate registrations'),data?.candidate_signups],
    [t('מועמדים שאימתו חשבון','Candidate verifications'),data?.candidate_verifications],
    [t('ארגונים שנרשמו','Organizations registered'),data?.organization_signups],
  ] as const;
  return <section className="detailPanel">
    <h2>{t('כניסות והרשמות לפי תקופה','Visitors and registrations by date')}</h2>
    <div className="orgToolbar">
      <label>{t('מתאריך','From')} <input type="date" value={range.from} max={range.to} onChange={e=>setRange({...range,from:e.target.value})}/></label>
      <label>{t('עד תאריך','Through')} <input type="date" value={range.to} min={range.from} onChange={e=>setRange({...range,to:e.target.value})}/></label>
    </div>
    {range.from>range.to&&<p role="alert">{t('תאריך הסיום חייב להיות ביום ההתחלה או אחריו.','End date must be on or after the start date.')}</p>}
    {error&&<p role="alert">{t('לא ניתן לטעון את המדדים. בחרו טווח של עד שנה ונסו שוב.','Could not load metrics. Choose a range of up to one year and try again.')}</p>}
    <div className="executiveMetrics" aria-live="polite">{rows.map(([label,value])=><article className="executiveMetric" key={label}><small>{label}</small><strong>{range.from&&range.to&&range.from<=range.to?value?.toLocaleString(lang)??'—':'—'}</strong></article>)}</div>
    <small>{t('מבקרים נספרים לפי דפדפן באתר הציבורי. אימות נספר בתאריך שבו החשבון אומת.','Visitors are counted by browser on the public website. Verifications are counted on the date they occur.')}{data?.visitor_data_from&&<> {t('נתוני מבקרים זמינים החל מיום','Visitor data starts on')} <bdi>{data.visitor_data_from}</bdi>.</>}</small>
  </section>;
}
