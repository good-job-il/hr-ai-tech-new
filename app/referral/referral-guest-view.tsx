'use client';
import {useEffect,useState} from 'react';
import LanguageLabel from '../language-label';
import './referral-guest.css';

type Referral={job_title:string;agency:string;anonymous:boolean;name:string|null;headline:string|null;summary:string|null};

export default function ReferralGuestView(){
  const [lang,setLang]=useState<'he'|'en'>('he');
  const [data,setData]=useState<Referral|null>(null);
  const [status,setStatus]=useState<'loading'|'expired'|'unavailable'|'ready'>('loading');
  const he=lang==='he',t=(a:string,b:string)=>he?a:b;
  useEffect(()=>{
    const controller=new AbortController();
    const url=new URL(window.location.href);
    setLang(url.searchParams.get('lang')==='en'?'en':'he');
    const token=url.hash.slice(1);
    if(!/^[A-Za-z0-9_-]{43}$/.test(token)){setStatus('expired');return}
    void fetch('/api/referral/guest',{
      method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',
      body:JSON.stringify({action:'view',token}),signal:controller.signal,
    }).then(async response=>{
      if(response.status===404){setStatus('expired');return}
      if(!response.ok)throw new Error('unavailable');
      const data=await response.json();
      if(!controller.signal.aborted){setData(data);setStatus('ready')}
    }).catch(()=>{if(!controller.signal.aborted)setStatus('unavailable')});
    return ()=>controller.abort();
  },[]);

  function switchLanguage(){
    const next=he?'en':'he';
    const url=new URL(window.location.href);
    url.searchParams.set('lang',next);
    window.history.replaceState(window.history.state,'',url);
    setLang(next);
  }

  return <main className="guestReferral" dir={he?'rtl':'ltr'} lang={lang}>
    <article className="guestReferralCard">
      <header className="guestReferralHeader">
        <p className="guestReferralAgency">{data?.agency??t('הפניית מועמד','Candidate referral')}</p>
        <button type="button" onClick={switchLanguage}><LanguageLabel lang={lang}/></button>
      </header>
      <h1>{data?.job_title??t('הפניית מועמד','Candidate referral')}</h1>
      {status==='loading'&&<p role="status">{t('טוען את ההפניה…','Loading referral…')}</p>}
      {status==='expired'&&<p role="alert">{t('הקישור אינו זמין או שתוקפו פג. אפשר לבקש מחברת ההשמה קישור חדש.','This link is unavailable or expired. Ask the recruitment agency for a new link.')}</p>}
      {status==='unavailable'&&<p role="alert">{t('לא ניתן לטעון כעת. נסו לרענן את העמוד.','Could not load the referral. Please refresh and try again.')}</p>}
      {data&&<>
        <h2>{data.anonymous?t('מועמד אנונימי','Anonymous candidate'):data.name||t('פרטי מועמד','Candidate details')}</h2>
        {data.headline&&<p>{data.headline}</p>}
        {data.summary&&<><h2>{t('סיכום מקצועי','Professional summary')}</h2><p className="guestReferralSummary">{data.summary}</p></>}
        <div className="guestReferralActions">
          <p>{t('אפשר להשיב ישירות למייל ההפניה כדי להעביר משוב לחברת ההשמה.','Reply to the referral email to send feedback to the recruitment agency.')}</p>
        </div>
      </>}
    </article>
    <footer className="guestReferralFooter">
      <a href="/?view=employers" aria-label={t('מידע למעסיקים על HR AI','HR AI for employers')}>
        <img src="/brand-hr-v1.png" width="36" height="36" alt=""/>
        <strong dir="ltr">hr-ai.tech</strong>
      </a>
      <ul>
        <li>{t('ניהול הפניות ומשוב במקום אחד','Manage referrals and feedback in one place')}</li>
        <li>{t('מעקב אחר מועמדים ושלבי גיוס','Track candidates and hiring stages')}</li>
        <li>{t('שיתוף מועמדים עם לקוחות','Share candidates with clients')}</li>
      </ul>
    </footer>
  </main>;
}
