'use client';

import {useEffect,useRef,useState} from 'react';
import {db} from '../lib/supabase';

type Registration={registration_date:string|null;verified_count:number;pending_count:number};
const pageSize=50;

export default function PlatformRegisteredAccounts({lang,onClose}:{lang:'he'|'en';onClose:()=>void}) {
 const he=lang==='he',t=(a:string,b:string)=>he?a:b;
 const heading=useRef<HTMLHeadingElement>(null);
 const [page,setPage]=useState(0);
 const [rows,setRows]=useState<Registration[]|null>(null);
 const [error,setError]=useState(false);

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
    <tbody>{rows.slice(0,pageSize).map(row=><tr key={row.registration_date??'unknown'}>
     <td>{row.registration_date?new Date(row.registration_date+'T00:00:00Z').toLocaleDateString(he?'he-IL':'en-US',{timeZone:'UTC'}):'—'}</td>
     <td data-count>{row.verified_count}</td>
     <td data-count>{row.pending_count}</td>
    </tr>)}</tbody>
   </table></div>:<p>{t('אין חשבונות להצגה.','There are no accounts to show.')}</p>}
  {(page>0||!!rows&&rows.length>pageSize)&&<div className="executiveAccountsPages">
   <button type="button" disabled={page===0||rows===null&&!error} onClick={()=>setPage(page-1)}>{t('הקודם','Previous')}</button>
   <span aria-live="polite">{t('עמוד','Page')} {page+1}</span>
   <button type="button" disabled={!rows||rows.length<=pageSize} onClick={()=>setPage(page+1)}>{t('הבא','Next')}</button>
  </div>}
 </section>;
}
