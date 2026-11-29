'use client';
import {useCapabilities} from '../lib/workspace-permissions';
import {useEffect,useState} from 'react';
import {db} from '../lib/supabase';import type {Application,Job} from './models';import {StatusChart} from './dashboards';import RecruitmentReport from './recruitment-report';
export default function OrganizationReports({org,jobs,apps,lang,initialJob=''}:{initialJob?:string;org:{id:string;name:string};jobs:Job[];apps:Application[];lang:'he'|'en'}){
 const t=(a:string,b:string)=>lang==='he'?a:b,[manual,M]=useState<Application[]>([]),[job,J]=useState(initialJob),[loading,L]=useState(true),[error,E]=useState('');
 useEffect(()=>{let alive=true;L(true);M([]);E('');void(async()=>{const rows:Application[]=[];for(let page=0;;page++){const r=await db!.from('candidate_placements').select('id,candidate_id,status,notes,source,created_at,job:jobs(id,title,location,organization_id)').eq('organization_id',org.id).order('id').range(page*500,page*500+499);if(!alive)return;if(r.error){E(t('טעינת הדוחות נכשלה. אין נתונים מלאים להצגה.','Unable to load complete report data.'));L(false);return}rows.push(...(r.data??[]).map(p=>({...p,cover_letter:p.notes,manual:true,job:(Array.isArray(p.job)?p.job[0]:p.job) as Job|null})));if((r.data?.length??0)<500)break}M(rows);L(false)})();return()=>{alive=false}},[org.id,lang]);
 const canReadReports=useCapabilities(org.id).can('reports.read');
 const [branch,setBranch]=useState('');
 const [source,setSource]=useState('');
 const [referrals,setReferrals]=useState<{referred:number;responded:number;waiting:number;median_response_hours:number|null;starts:number}|null>(null);
 const [referralError,setReferralError]=useState(false);
 const sources=[...new Set([...apps,...manual].map(row=>row.source||(row.manual?'manual':'platform')))].sort();
 const branches=[...new Set(jobs.map(item=>item.location).filter(Boolean))].sort();
 const rows=[...apps,...manual].filter(row=>(!job||row.job?.id===job)&&(!branch||row.job?.location===branch)&&(!source||(row.source||(row.manual?'manual':'platform'))===source));
 useEffect(()=>{
   let current=true;
   setReferrals(null);setReferralError(false);
   if(canReadReports)void db!.rpc('recruitment_referral_report',{org:org.id,job:job||null,branch:branch||null,intake_source:source||null}).then(result=>{
     if(!current)return;
     if(result.error)setReferralError(true);else setReferrals(result.data);
   });
   return()=>{current=false;};
 },[canReadReports,org.id,job,branch,source]);
 return <section className="orgReports"><div className="orgPageHeading"><div><span className="eyebrow">{org.name}</span><h1>{t('דוחות גיוס','Recruitment reports')}</h1><p>{t('תמונת מצב המבוססת על מועמדויות והיסטוריית התהליך בארגון.','An overview based on your organization’s applications and recorded history.')}</p></div><label>{t('משרה','Job')}<select value={job} onChange={e=>J(e.target.value)}><option value="">{t('כל המשרות','All jobs')}</option>{jobs.map(j=><option key={j.id} value={j.id}>{j.title}</option>)}</select></label></div>
 <div className="orgToolbar">
   <label>{t('סניף או מיקום','Branch or location')}<select value={branch} onChange={event=>setBranch(event.target.value)}>
     <option value="">{t('כל המיקומים','All locations')}</option>{branches.map(item=><option key={item}>{item}</option>)}
   </select></label>
   <label>{t('מקור מועמדות','Intake source')}<select value={source} onChange={event=>setSource(event.target.value)}>
     <option value="">{t('כל המקורות','All sources')}</option>{sources.map(item=><option value={item} key={item}>{item==='manual'?t('ידני','Manual'):item==='platform'?t('הגשה באתר','Platform application'):item}</option>)}
   </select></label>
 </div>
 {referralError&&<p role="status">{t('טעינת מדדי ההפניות נכשלה.','Could not load referral metrics.')}</p>}
 {referrals&&<section className="detailPanel"><h2>{t('הפניות ומשוב מעסיקים','Referrals and employer feedback')}</h2>
  <div className="orgReportSummary">
   <span><b>{referrals.referred}</b>{t('הופנו','Referred')}</span>
   <span><b>{referrals.responded}</b>{t('התקבלה תשובה','Responded')}</span>
   <span><b>{referrals.waiting}</b>{t('ממתינות לתשובה','Awaiting response')}</span>
   <span><b>{referrals.median_response_hours??'—'}</b>{t('זמן חציוני לתשובה בשעות','Median hours to response')}</span>
   <span><b>{referrals.starts}</b>{t('התחלות עבודה שתועדו','Recorded starts')}</span>
  </div>
 </section>}
 {loading?<p role="status">{t('טוען נתוני דוחות…','Loading report data…')}</p>:error?<p role="alert" className="message">{error}</p>:<><div className="orgReportSummary"><span><b>{rows.length}</b>{t('מועמדויות','Applications')}</span><span><b>{rows.filter(r=>r.status==='interview').length}</b>{t('בשלב ראיון','Interview stage')}</span><span><b>{rows.filter(r=>r.status==='hired').length}</b>{t('התקבלו','Hired')}</span></div><section className="detailPanel"><h2>{t('התפלגות השלבים הנוכחית','Current stage distribution')}</h2><StatusChart apps={rows} lang={lang}/></section><RecruitmentReport rows={rows} lang={lang}/></>}</section>
}
