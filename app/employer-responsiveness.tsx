'use client';

import {useEffect, useState} from 'react';
import {db} from '../lib/supabase';

type EmployerResponse = {valid_until: string} & (
  {status: 'insufficient_data'} |
  {status: 'ready'; sample_size: number; response_rate: number; median_response_seconds: number|null}
);

function responseTime(seconds: number, lang: 'he'|'en') {
  if (seconds < 3600) return lang === 'he' ? 'פחות משעה' : 'Less than an hour';
  const unit = seconds < 86400 ? 'hour' : 'day';
  return new Intl.NumberFormat(lang, {style:'unit',unit,unitDisplay:'long',maximumFractionDigits:1})
    .format(seconds / (unit === 'hour' ? 3600 : 86400));
}

export default function EmployerResponsiveness({jobId, lang}: {jobId:string; lang:'he'|'en'}) {
  const [result,setResult] = useState<EmployerResponse|null>(null);

  useEffect(() => {
    if (!db) return;
    const client = db;
    let generation = 0;
    let timer: ReturnType<typeof setTimeout>|undefined;

    async function refresh() {
      const request = ++generation;
      clearTimeout(timer);
      setResult(previous => previous && Date.parse(previous.valid_until)>Date.now()?previous:null);
      const {data,error} = await client.rpc('employer_responsiveness', {vacancy:jobId});
      if (request !== generation) return;
      const response = error ? null : data as EmployerResponse|null;
      const remaining = response ? Date.parse(response.valid_until)-Date.now() : 0;
      setResult(remaining>0?response:null);
      if (remaining>0) timer=setTimeout(refresh,Math.min(remaining,2147483647));
    }

    function refreshWhenVisible() {
      if (document.visibilityState==='visible') void refresh();
    }

    void refresh();
    document.addEventListener('visibilitychange',refreshWhenVisible);
    return () => {
      generation++;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange',refreshWhenVisible);
    };
  },[jobId]);

  if (!result || Date.parse(result.valid_until)<=Date.now()) return null;
  const he=lang==='he';
  return <section className="detailPanel" aria-label={he?'תגובתיות המעסיק':'Employer responsiveness'}>
    <h2>{he?'תגובתיות המעסיק':'Employer responsiveness'}</h2>
    {result.status==='insufficient_data' ? <p>{he?'עדיין אין מספיק נתונים':'Not enough data yet'}</p> : <>
      <p><strong><bdi>{result.response_rate}%</bdi></strong> {he?'מההגשות קיבלו תשובה':'of applications received a reply'}</p>
      {result.median_response_seconds!==null && <p>{he?'זמן תגובה טיפוסי':'Typical reply time'} · <strong>{responseTime(result.median_response_seconds,lang)}</strong></p>}
      <p className="muted">{he?`לפי ${result.sample_size} הגשות מחשבונות מועמדים ב־90 הימים האחרונים. נמדדו הודעות ששלח צוות הגיוס דרך הפלטפורמה.`:`Based on ${result.sample_size} applications from candidate accounts in the last 90 days. Includes replies sent by the hiring team through the platform.`}</p>
    </>}
  </section>;
}
