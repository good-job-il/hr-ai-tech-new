'use client';

import {useEffect,useRef,useState} from 'react';
import {db} from '../lib/supabase';

type Metrics={candidate_signups:number;candidate_verifications:number;organization_signups:number;unique_browsers:number;visitor_data_from:string|null};
type Metric='visitors'|'signups'|'verifications'|'organizations';
type Range={from:string;to:string};
type DetailRow={visit_date:string|null;visitor_count:number|null;display_name:string|null;registered_at:string|null;verified_at:string|null;organization_kind:string|null};
type Language='he'|'en';
const pageSize=50;
const dateInIsrael=(date:Date)=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jerusalem'}).format(date);
const validRange=({from,to}:Range)=>Boolean(from&&to&&from<=to);

function RegistrationDetails({metric,label,range,lang,onClose}:{metric:Metric;label:string;range:Range;lang:Language;onClose:()=>void}){
  const he=lang==='he',t=(a:string,b:string)=>he?a:b;
  const heading=useRef<HTMLHeadingElement>(null);
  const [page,setPage]=useState(0);
  const [rows,setRows]=useState<DetailRow[]|null>(null);
  const [error,setError]=useState(false);
  const visitors=metric==='visitors',organizations=metric==='organizations';
  const dateTime=new Intl.DateTimeFormat(he?'he-IL':'en-GB',{timeZone:'Asia/Jerusalem',dateStyle:'short',timeStyle:'short'});
  const day=new Intl.DateTimeFormat(he?'he-IL':'en-GB',{timeZone:'UTC',dateStyle:'short'});
  const formatTime=(value:string|null)=>value?dateTime.format(new Date(value)):'—';
  const organizationType=(value:string|null)=>value==='agency'?t('חברת השמה','Recruitment agency'):value==='employer'?t('מעסיק','Employer'):value??'—';

  useEffect(()=>{
    heading.current?.scrollIntoView({block:'nearest'});
    heading.current?.focus({preventScroll:true});
  },[]);
  useEffect(()=>{
    if(!db){setError(true);return;}
    const request=new AbortController();
    void db.rpc('platform_registration_metric_details',{metric,from_day:range.from,through_day:range.to,page_offset:page*pageSize})
      .abortSignal(request.signal).then(result=>{
        if(request.signal.aborted)return;
        if(result.error)setError(true);
        else setRows(result.data??[]);
      });
    return ()=>request.abort();
  },[metric,range.from,range.to,page]);

  function move(next:number){
    setRows(null);
    setError(false);
    setPage(next);
  }

  return <section id="registration-metric-details" className="detailPanel executiveOrganizations registrationMetricDetails" aria-labelledby="registration-metric-heading">
    <div className="sectionHead">
      <h3 ref={heading} tabIndex={-1} id="registration-metric-heading">{label}</h3>
      <button type="button" onClick={onClose}>{t('סגירה','Close')}</button>
    </div>
    {visitors&&<p className="muted">{t('הפירוט מציג דפדפנים ייחודיים בכל יום. דפדפן שחזר ביום אחר יכול להופיע בשני ימים. הביקורים אינם משויכים לחשבונות מועמדים.','The report shows unique browsers per day. A browser can appear on multiple days. Visits are not linked to candidate accounts.')}</p>}
    {error?<p role="alert">{t('לא ניתן לטעון את הפירוט.','Could not load the details.')}</p>:rows===null?<p role="status">{t('טוען פירוט…','Loading details…')}</p>:rows.length?
      <div className="executiveTableScroll"><table>
        <thead><tr>
          <th scope="col">{visitors?t('תאריך ביקור','Visit date'):organizations?t('ארגון','Organization'):t('שם מועמד','Candidate name')}</th>
          <th scope="col">{visitors?t('דפדפנים ייחודיים','Unique browsers'):t('מועד הרשמה','Registration time')}</th>
          {!visitors&&<th scope="col">{organizations?t('סוג ארגון','Organization type'):t('מועד אימות','Verification time')}</th>}
        </tr></thead>
        <tbody>{rows.slice(0,pageSize).map((row,index)=><tr key={index}>
          <td><bdi>{visitors&&row.visit_date?day.format(new Date(row.visit_date+'T00:00:00Z')):row.display_name||t('ללא שם שמור','No name on file')}</bdi></td>
          <td><bdi>{visitors?row.visitor_count?.toLocaleString(lang):formatTime(row.registered_at)}</bdi></td>
          {!visitors&&<td><bdi>{organizations?organizationType(row.organization_kind):row.verified_at?formatTime(row.verified_at):t('ממתין לאימות','Awaiting verification')}</bdi></td>}
        </tr>)}</tbody>
      </table></div>:<p>{t('אין נתונים בטווח שבחרתם.','There are no records in the selected date range.')}</p>}
    {(page>0||!!rows&&rows.length>pageSize)&&<div className="executiveAccountsPages">
      <button type="button" disabled={page===0||rows===null&&!error} onClick={()=>move(page-1)}>{t('הקודם','Previous')}</button>
      <span aria-live="polite">{t('עמוד','Page')} {page+1}</span>
      <button type="button" disabled={!rows||rows.length<=pageSize} onClick={()=>move(page+1)}>{t('הבא','Next')}</button>
    </div>}
  </section>;
}

export default function PlatformRegistrationMetrics({lang}:{lang:Language}){
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const [range,setRange]=useState(()=>({from:dateInIsrael(new Date(Date.now()-29*86400000)),to:dateInIsrael(new Date())}));
  const [data,setData]=useState<Metrics|null>(null);
  const [error,setError]=useState(false);
  const [selected,setSelected]=useState<Metric|null>(null);
  const selectedButton=useRef<HTMLButtonElement|null>(null);
  useEffect(()=>{
    if(!db||!validRange(range))return;
    const controller=new AbortController();
    void db.rpc('platform_registration_metrics',{from_day:range.from,through_day:range.to}).abortSignal(controller.signal).then(result=>{
      if(controller.signal.aborted)return;
      setError(Boolean(result.error));
      setData(result.error?null:result.data);
    });
    return()=>controller.abort();
  },[range.from,range.to]);

  function changeRange(next:Range){
    if(next.from===range.from&&next.to===range.to)return;
    setData(null);
    setError(false);
    setRange(next);
  }

  const visitorAvailable=Boolean(data?.visitor_data_from&&data.visitor_data_from<=range.to);
  const rows=[
    ['visitors',t('מבקרים ייחודיים','Unique visitors'),visitorAvailable?data?.unique_browsers:null],
    ['signups',t('מועמדים שנרשמו','Candidate registrations'),data?.candidate_signups],
    ['verifications',t('מועמדים שאימתו חשבון','Candidate verifications'),data?.candidate_verifications],
    ['organizations',t('ארגונים שנרשמו','Organizations registered'),data?.organization_signups],
  ] as const;
  const detail=rows.find(([id])=>id===selected);

  return <section className="detailPanel platformRegistrationMetrics" id="platform-registration-metrics">
    <h2>{t('כניסות והרשמות לפי תקופה','Visitors and registrations by date')}</h2>
    <div className="orgToolbar">
      <label>{t('מתאריך','From')} <input type="date" value={range.from} max={range.to} onChange={e=>changeRange({...range,from:e.target.value})}/></label>
      <label>{t('עד תאריך','Through')} <input type="date" value={range.to} min={range.from} onChange={e=>changeRange({...range,to:e.target.value})}/></label>
    </div>
    {range.from>range.to&&<p role="alert">{t('תאריך הסיום חייב להיות ביום ההתחלה או אחריו.','End date must be on or after the start date.')}</p>}
    {error&&<p role="alert">{t('לא ניתן לטעון את המדדים. בחרו טווח של עד שנה ונסו שוב.','Could not load metrics. Choose a range of up to one year and try again.')}</p>}
    <div className="executiveMetrics" aria-live="polite">{rows.map(([id,label,value])=>
      <button type="button" className="executiveMetric" key={id} disabled={!validRange(range)||!data} aria-expanded={selected===id}
        aria-controls={selected===id&&validRange(range)?'registration-metric-details':undefined}
        onClick={event=>{selectedButton.current=event.currentTarget;setSelected(selected===id?null:id)}}>
        <small>{label}</small><strong>{validRange(range)?value?.toLocaleString(lang)??'—':'—'}</strong>
        <span>{t('לצפייה בפירוט','View details')}</span>
      </button>)}</div>
    {detail&&validRange(range)&&<RegistrationDetails key={detail[0]+range.from+range.to} metric={detail[0]} label={detail[1]} range={range} lang={lang}
      onClose={()=>{setSelected(null);selectedButton.current?.focus()}}/>}
    <small>{t('מבקרים נספרים לפי דפדפן באתר הציבורי. אימות נספר בתאריך שבו החשבון אומת.','Visitors are counted by browser on the public website. Verifications are counted on the date they occur.')}{data?.visitor_data_from&&<> {t('נתוני מבקרים זמינים החל מיום','Visitor data starts on')} <bdi>{data.visitor_data_from}</bdi>.</>}</small>
  </section>;
}
