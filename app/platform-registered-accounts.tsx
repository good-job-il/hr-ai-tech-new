'use client';

import {Fragment,useEffect,useRef,useState} from 'react';
import {db} from '../lib/supabase';

type Registration={registration_date:string|null;verified_count:number;pending_count:number};
type CandidateName={display_name:string;email_verified:boolean};
const pageSize=50;

function NamesForDate({date,lang}:{date:string|null;lang:'he'|'en'}) {
 const t=(a:string,b:string)=>lang==='he'?a:b;
 const [page,setPage]=useState(0);
 const [names,setNames]=useState<CandidateName[]|null>(null);
 const [error,setError]=useState(false);

 useEffect(()=>{
  const request=new AbortController();
  if(!db){setError(true);return;}
  void db.rpc('platform_candidate_registration_names',{registration_day:date,page_offset:page*pageSize}).abortSignal(request.signal)
   .then(result=>{
    if(request.signal.aborted)return;
    if(result.error)setError(true);
    else setNames(result.data??[]);
   });
  return ()=>request.abort();
 },[date,page]);

 function move(next:number) {
  setError(false);
  setNames(null);
  setPage(next);
 }

 return <div id="registered-candidate-names" className="executiveCandidateNames">
  {error?<p role="alert">{t('לא ניתן לטעון את שמות המועמדים.','Unable to load candidate names.')}</p>:names===null?<p role="status">{t('טוען שמות…','Loading names…')}</p>:names.length?
   <ul aria-label={t('מועמדים שנרשמו בתאריך זה','Candidates registered on this date')}>
    {names.slice(0,pageSize).map((candidate,index)=><li key={index}>
     <strong><bdi>{candidate.display_name||t('ללא שם שמור','No name on file')}</bdi></strong>
     <span>{candidate.email_verified?t('מייל מאומת','Email confirmed'):t('ממתין לאימות','Awaiting confirmation')}</span>
    </li>)}
   </ul>:<p>{t('אין חשבונות להצגה.','There are no accounts to show.')}</p>}
  {(page>0||!!names&&names.length>pageSize)&&<div className="executiveAccountsPages">
   <button type="button" disabled={page===0} onClick={()=>move(page-1)}>{t('הקודם','Previous')}</button>
   <span aria-live="polite">{t('עמוד','Page')} {page+1}</span>
   <button type="button" disabled={!names||names.length<=pageSize} onClick={()=>move(page+1)}>{t('הבא','Next')}</button>
  </div>}
 </div>;
}

export default function PlatformRegisteredAccounts({lang,onClose}:{lang:'he'|'en';onClose:()=>void}) {
 const he=lang==='he',t=(a:string,b:string)=>he?a:b;
 const heading=useRef<HTMLHeadingElement>(null);
 const [page,setPage]=useState(0);
 const [rows,setRows]=useState<Registration[]|null>(null);
 const [error,setError]=useState(false);
 const [expandedDate,setExpandedDate]=useState<string|null|undefined>(undefined);

 useEffect(()=>{
  heading.current?.scrollIntoView({block:'start'});
  heading.current?.focus({preventScroll:true});
 },[]);

 useEffect(()=>{
  const request=new AbortController();
  setRows(null);
  setError(false);
  if(!db){setError(true);return;}
  void db.rpc('platform_registered_candidate_accounts',{page_offset:page*pageSize}).abortSignal(request.signal)
   .then(result=>{
    if(request.signal.aborted)return;
    if(result.error)setError(true);
    else setRows(result.data??[]);
   });
  return ()=>request.abort();
 },[page]);

 return <section className="detailPanel executiveOrganizations" id="registered-candidate-accounts" aria-labelledby="registered-candidate-accounts-heading">
  <div className="sectionHead">
   <h2 ref={heading} tabIndex={-1} id="registered-candidate-accounts-heading">{t('חשבונות מועמדים רשומים','Registered candidate accounts')}</h2>
   <button type="button" onClick={onClose}>{t('סגירה','Close')}</button>
  </div>
  {error?<p role="alert">{t('לא ניתן לטעון את פירוט ההרשמות.','Unable to load registration details.')}</p>:rows===null?<p role="status">{t('טוען פירוט הרשמות…','Loading registrations…')}</p>:rows.length?
   <div className="executiveTableScroll"><table className="executiveAccountTable">
    <thead><tr><th scope="col">{t('תאריך הרשמה','Registration date')}</th><th scope="col">{t('מייל מאומת','Email confirmed')}</th><th scope="col">{t('ממתינים לאימות','Awaiting confirmation')}</th></tr></thead>
    <tbody>{rows.slice(0,pageSize).map(row=>{
     const date=row.registration_date;
     const label=date?new Date(date+'T00:00:00Z').toLocaleDateString(he?'he-IL':'en-US',{timeZone:'UTC'}):t('ללא תאריך','No date');
     const expanded=expandedDate===date;
     return <Fragment key={date??'unknown'}>
      <tr>
       <td><button type="button" className="executiveRegistrationDate" aria-label={t('שמות המועמדים שנרשמו בתאריך ','Names of candidates registered on ')+label} aria-expanded={expanded} aria-controls={expanded?'registered-candidate-names':undefined} onClick={()=>setExpandedDate(expanded?undefined:date)}>
        <span>{label}</span><span aria-hidden="true">{expanded?'−':'+'}</span>
       </button></td>
       <td data-count>{row.verified_count}</td>
       <td data-count>{row.pending_count}</td>
      </tr>
      {expanded&&<tr><td colSpan={3}><NamesForDate date={date} lang={lang}/></td></tr>}
     </Fragment>;
    })}</tbody>
   </table></div>:<p>{t('אין חשבונות להצגה.','There are no accounts to show.')}</p>}
  {(page>0||!!rows&&rows.length>pageSize)&&<div className="executiveAccountsPages">
   <button type="button" disabled={page===0||rows===null&&!error} onClick={()=>{setExpandedDate(undefined);setPage(page-1)}}>{t('הקודם','Previous')}</button>
   <span aria-live="polite">{t('עמוד','Page')} {page+1}</span>
   <button type="button" disabled={!rows||rows.length<=pageSize} onClick={()=>{setExpandedDate(undefined);setPage(page+1)}}>{t('הבא','Next')}</button>
  </div>}
 </section>;
}
