'use client';

import {useEffect,useRef,useState} from 'react';
import {db} from '../lib/supabase';
import {statusText} from './models';

type ApplicationRow={
 applicant_name:string;applicant_hint:string;is_guest:boolean;
 job_title:string;submitted_at:string|null;application_status:string;
};
const pageSize=50;

export default function PlatformApplications({lang,onClose}:{lang:'he'|'en';onClose:()=>void}) {
 const he=lang==='he',t=(a:string,b:string)=>he?a:b;
 const heading=useRef<HTMLHeadingElement>(null);
 const [page,setPage]=useState(0);
 const [rows,setRows]=useState<ApplicationRow[]|null>(null);
 const [error,setError]=useState(false);
 const timeFormat=new Intl.DateTimeFormat(he?'he-IL':'en-GB',{
  dateStyle:'short',timeStyle:'short',timeZone:'Asia/Jerusalem'
 });

 useEffect(()=>{
  heading.current?.scrollIntoView({block:'start'});
  heading.current?.focus({preventScroll:true});
 },[]);

 useEffect(()=>{
  const request=new AbortController();
  if(!db){setError(true);return;}
  void db.rpc('platform_application_details',{page_offset:page*pageSize}).abortSignal(request.signal)
   .then(result=>{
    if(request.signal.aborted)return;
    if(result.error)setError(true);
    else setRows(result.data??[]);
   });
  return ()=>request.abort();
 },[page]);

 function move(next:number) {
  setRows(null);
  setError(false);
  setPage(next);
 }

 return <section className="detailPanel executiveOrganizations" id="platform-applications" aria-labelledby="platform-applications-heading">
  <div className="sectionHead">
   <h2 ref={heading} tabIndex={-1} id="platform-applications-heading">{t('הגשות שנשמרו בפלטפורמה','Applications received by hr-ai.tech')}</h2>
   <button type="button" onClick={onClose}>{t('סגירה','Close')}</button>
  </div>
  {error?<p role="alert">{t('לא ניתן לטעון את ההגשות.','Unable to load applications.')}</p>:rows===null?<p role="status">{t('טוען הגשות…','Loading applications…')}</p>:rows.length?
   <div className="executiveTableScroll"><table className="executiveAccountTable executiveApplicationsTable">
    <thead><tr>
     <th scope="col">{t('מועמד','Applicant')}</th><th scope="col">{t('משרה','Job')}</th>
     <th scope="col">{t('מועד הגשה','Submitted at')}</th><th scope="col">{t('סטטוס','Status')}</th>
    </tr></thead>
    <tbody>{rows.slice(0,pageSize).map((row,index)=><tr key={page*pageSize+index}>
     <td><bdi>{row.applicant_name||t(row.is_guest?'מועמד אורח':'ללא שם שמור',row.is_guest?'Guest applicant':'No name on file')}</bdi>
      {!row.applicant_name&&row.applicant_hint&&<small className="executiveApplicantHint"><bdi dir="ltr">{row.applicant_hint}</bdi></small>}
     </td>
     <td><bdi>{row.job_title||'—'}</bdi></td>
     <td>{row.submitted_at?<time dateTime={row.submitted_at}>{timeFormat.format(new Date(row.submitted_at))}</time>:'—'}</td>
     <td>{statusText[row.application_status]?.[he?0:1]??t('סטטוס לא ידוע','Unknown status')}</td>
    </tr>)}</tbody>
   </table></div>:<p>{t('אין הגשות להצגה.','There are no applications to show.')}</p>}
  {(page>0||!!rows&&rows.length>pageSize)&&<div className="executiveAccountsPages">
   <button type="button" disabled={page===0||rows===null&&!error} onClick={()=>move(page-1)}>{t('הקודם','Previous')}</button>
   <span aria-live="polite">{t('עמוד','Page')} {page+1}</span>
   <button type="button" disabled={!rows||rows.length<=pageSize} onClick={()=>move(page+1)}>{t('הבא','Next')}</button>
  </div>}
 </section>;
}
