'use client';

import {useEffect, useState} from 'react';
import {db} from '../lib/supabase';
import ExternalWebsiteIntake from './external-website-intake';

type Connection = {domain: string; active: boolean};
type Props = {org: string; lang:'he'|'en'};

export function WebsiteIntakeSettings({org,lang}: Props) {
  const t = (he:string,en:string) => lang === 'he' ? he : en;
  const [connection,setConnection] = useState<Connection|null>(null);
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [problem,setProblem] = useState(false);
  const [notice,setNotice] = useState('');

  useEffect(() => {
    let mounted = true;
    void db!.rpc('website_intake_settings',{org}).then(({data,error}) => {
      if (!mounted) return;
      setProblem(!!error);
      setConnection(error ? null : data);
      setLoading(false);
    });
    return () => { mounted = false; };
  }, [org]);

  async function save(domain:string|null, digest:string|null) {
    setBusy(true);
    setNotice('');
    const {error} = await db!.rpc('set_website_intake',{org,domain,digest});
    if (error) setNotice(t('החיבור לא נשמר. בדקו את הפרטים ואת הרשאות הניהול.','Unable to save. Check the details and your administrator permissions.'));
    else {
      setConnection(domain ? {domain,active:true} : null);
      setNotice(digest ? t('החיבור פעיל. אפשר לשלוח פנייה לבדיקה.','Connected. You can send a test submission.')
        : t('החיבור נותק. הכרטיסים שכבר נקלטו נשמרו.','Disconnected. Existing cards were kept.'));
    }
    setBusy(false);
  }

  return <><ExternalWebsiteIntake key={org} org={org} lang={lang}/><section className="detailPanel">
    <h2>{t('חיבור WordPress','WordPress connection')}</h2>
    <p>{t('קליטת פניות מאתר הארגון ישירות למאגר הפרטי שלו.','Collect inquiries from your organization’s website in its private pool.')}</p>
    {loading ? <p>{t('טוען…','Loading…')}</p> : problem ? <p role="alert">{t('לא ניתן לטעון את החיבור.','Unable to load the connection.')}</p> : <>
      {connection && <p>{connection.active?t('מחובר','Connected'):t('נדרשת הפעלה מחדש','Reconnection required')} · <bdi>{connection.domain}</bdi></p>}
      <ol>
        <li><a href="/downloads/hr-ai-candidate-intake.zip" download>{t('הורידו את תוסף WordPress','Download the WordPress plugin')}</a> {t('והפעילו אותו באתר שלכם.','and activate it on your site.')}</li>
        <li>{t('פתחו ב־WordPress את מסך קליטת מועמדים ל־HR AI והעתיקו את טביעת האצבע.','Open Candidate intake in WordPress Settings and copy the fingerprint.')}</li>
        <li>{t('אחרי החיבור, הוסיפו לטיוטה את הקוד הקצר','After connecting, add the shortcode to a draft')} <code dir="ltr">[good_job_candidate_intake]</code> {t('ובדקו פנייה בכרטיסיית ״פניות מהאתר״ במסך מועמדים.','and send a test. Find it under Website inquiries in Candidates.')}</li>
      </ol>
      <form key={connection?.domain??'new'} onSubmit={e=>{
        e.preventDefault();
        const form=e.currentTarget, data=new FormData(form);
        void save(String(data.get('domain')).trim().toLowerCase(),String(data.get('digest')).trim().toLowerCase());
      }}>
        <label>{t('דומיין האתר','Website domain')}<input name="domain" dir="ltr" required maxLength={253} defaultValue={connection?.domain} placeholder="example.org" /></label>
        <label>{t('טביעת האצבע מהתוסף','Plugin fingerprint')}<input name="digest" dir="ltr" required maxLength={64} pattern="[0-9A-Fa-f]{64}" autoComplete="off" spellCheck={false}/></label>
        <button className="gradientButton" disabled={busy}>{connection?t('עדכון חיבור','Update connection'):t('חיבור הטופס','Connect form')}</button>
      </form>
      {connection && <button type="button" disabled={busy} onClick={()=>void save(null,null)}>{t('ניתוק החיבור','Disconnect')}</button>}
    </>}
    {notice && <p role="status">{notice}</p>}
  </section></>;
}

type Inquiry = {id:string;owner_id:string;full_name:string;email:string;visibility:string;created_at:string};
const pageSize = 25;

export function WebsiteIntakeList({org,lang,onOpen}: Props & {onOpen:(row:Inquiry)=>void}) {
  const t = (he:string,en:string) => lang === 'he' ? he : en;
  const [page,setPage] = useState(0);
  const [rows,setRows] = useState<Inquiry[]|null>(null);
  const [error,setError] = useState(false);
  const [refresh,setRefresh] = useState(0);
  useEffect(() => {
    let mounted = true;
    void db!.rpc('organization_website_intake',{org,amount:pageSize+1,start_at:page*pageSize}).then(({data,error}) => {
      if (!mounted) return;
      setError(!!error);
      setRows(data??[]);
    });
    return () => { mounted = false; };
  },[org,page,refresh]);
  function load(nextPage:number) {
    setError(false);
    setRows(null);
    setPage(nextPage);
    setRefresh(value=>value+1);
  }
  return <section className="detailPanel">
    <h2>{t('פניות מהאתר','Website inquiries')}</h2>
    <button type="button" onClick={()=>load(page)}>{t('רענון','Refresh')}</button>
    {error ? <p role="alert">{t('טעינת הפניות נכשלה.','Unable to load inquiries.')}</p>
      : rows === null ? <p role="status">{t('טוען פניות…','Loading inquiries…')}</p>
      : <>{rows.length ? <ul>{rows.slice(0,pageSize).map(row=><li key={row.id}>
        <button type="button" onClick={()=>onOpen(row)}><bdi>{row.full_name}</bdi></button>{' '}
        <time dateTime={row.created_at}>{new Date(row.created_at).toLocaleDateString(lang)}</time>
      </li>)}</ul> : <p>{t('אין פניות להצגה.','No inquiries to show.')}</p>}
      {page>0 && <button type="button" onClick={()=>load(page-1)}>{t('הקודם','Previous')}</button>}
      {rows.length>pageSize && <button type="button" onClick={()=>load(page+1)}>{t('הבא','Next')}</button>}</>}
  </section>;
}
