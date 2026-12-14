'use client';

import {useEffect,useState} from 'react';
import {db} from '../lib/supabase';
import {parseImport} from '../lib/job-import.mjs';
import './admin-job-import.css';

type Draft = Record<string,string>;
type Batch = {id:string;filename:string;status:string;added:number;skipped:number;created_at:string};

export default function AdminJobImport({lang,onImported}:{lang:'he'|'en';onImported?:()=>void}){
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const [url,setUrl]=useState('');
  const [drafts,setDrafts]=useState<Draft[]>([]);
  const [excluded,setExcluded]=useState<Set<number>>(new Set());
  const [filename,setFilename]=useState('');
  const [batches,setBatches]=useState<Batch[]>([]);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [historyFailed,setHistoryFailed]=useState(false);
  const [partial,setPartial]=useState(false);
  const selected=drafts.filter((_,index)=>!excluded.has(index));
  const complete=selected.every(row=>row.company?.trim()&&row.location?.trim());

  async function loadHistory(){
    const {data,error}=await db!.from('job_import_batches').select('id,filename,status,added,skipped,created_at')
      .order('created_at',{ascending:false}).limit(30);
    setHistoryFailed(!!error);
    if(!error)setBatches(data??[]);
  }
  useEffect(()=>{void loadHistory()},[]);

  function resetPreview(){
    setDrafts([]);
    setExcluded(new Set());
    setMessage('');
    setPartial(false);
  }

  async function fromLink(){
    resetPreview();
    setBusy(true);
    try{
      const session=(await db!.auth.getSession()).data.session;
      if(!session){setMessage(t('יש להתחבר כמנהל פלטפורמה.','Sign in as a platform administrator.'));return;}
      const response=await fetch('/api/job-import-preview',{
        method:'POST',
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},
        body:JSON.stringify({url}),
      });
      const body=await response.json();
      if(!response.ok){
        const transportMessages:Record<string,string>={
          source_dns:t('HR AI לא הצליח לאתר את כתובת השרת של אתר המקור.','HR AI could not resolve the source hostname.'),
          source_timeout:t('אתר המקור לא הגיב בזמן.','The source did not respond in time.'),
          source_tls:t('לא ניתן היה לאמת את החיבור המאובטח לאתר המקור.','The secure connection to the source could not be verified.'),
          source_connection:t('החיבור מאתר HR AI לשרת המקור נכשל.','The connection from HR AI to the source server failed.'),
          source_format:t('אתר המקור החזיר תוכן בפורמט שלא ניתן לקרוא.','The source returned an unreadable response format.'),
        };
        const httpStatus=typeof body.error==='string'?/^source_http_(\d{3})$/u.exec(body.error)?.[1]:null;
        setMessage(body.error==='invalid_url'?t('הזינו כתובת HTTPS של עמוד משרה או קריירה ציבורי.','Enter the HTTPS address of a public job or careers page.')
          :body.error==='source_blocks_import'?t('AllJobs החזיר מסך אימות במקום משרות. לא היה אפשר לקרוא את העמוד.','AllJobs returned a verification page instead of jobs. The page could not be read.')
          :body.error==='source_denied'?t('אתר המקור דחה את בקשת הקריאה מ־HR AI.','The source website denied the request from HR AI.')
          :body.error==='source_busy'?t('אתר המקור הגביל את קצב הבקשות. אפשר לנסות שוב מאוחר יותר.','The source website is rate limiting requests. Try again later.')
          :httpStatus?t('אתר המקור החזיר שגיאה '+httpStatus+'.','The source returned HTTP '+httpStatus+'.')
          :transportMessages[body.error]??t('לא ניתן לקרוא את העמוד. נסו קישור ישיר למשרה בעמוד ציבורי.','Could not read the page. Try a direct public job link.'));
        return;
      }
      if(!Array.isArray(body.records)||!body.records.length){
        setMessage(t('לא זוהתה משרה בעמוד. נסו קישור ישיר לעמוד משרה.','No job was detected. Try a direct job link.'));
        return;
      }
      setFilename(new URL(url.trim()).hostname);
      setDrafts(body.records);
      setPartial(Boolean(body.more||body.unavailable));
    }catch{
      setMessage(t('טעינת התצוגה נכשלה. אפשר לנסות שוב.','Unable to load the preview. Try again.'));
    }finally{setBusy(false);}
  }

  async function fromFile(file:File){
    resetPreview();
    setBusy(true);
    try{
      if(file.size>2_000_000)throw Error('Too large');
      setDrafts(parseImport(await file.text(),file.name));
      setFilename(file.name.slice(0,240));
    }catch{
      setMessage(t('נדרש קובץ CSV או JSON תקין עד 2MB ועד 200 משרות.','Choose a valid CSV or JSON file up to 2 MB and 200 jobs.'));
    }finally{setBusy(false);}
  }

  async function importDrafts(){
    if(!selected.length||!complete||busy)return;
    setBusy(true);
    setMessage('');
    try{
      const records=parseImport(JSON.stringify(selected),'drafts.json');
      const staged=await db!.rpc('stage_job_import',{filename,records});
      if(staged.error)throw staged.error;
      const processed=await db!.rpc('process_job_import',{batch:staged.data});
      if(processed.error||!processed.data?.success)throw Error('Import failed');
      resetPreview();
      setMessage(t(`נוספו ${processed.data.added} טיוטות. דולגו ${processed.data.skipped} כפילויות.`,
        `Added ${processed.data.added} drafts. Skipped ${processed.data.skipped} duplicates.`));
      await loadHistory();
      onImported?.();
    }catch{
      setMessage(t('לא ניתן היה להשלים את הייבוא. בדקו את השדות ונסו שוב.','The import could not be completed. Check the fields and try again.'));
    }finally{setBusy(false);}
  }

  function edit(index:number,key:string,value:string){
    setDrafts(items=>items.map((row,i)=>i===index?{...row,[key]:value}:row));
  }

  return <div className="adminJobImport">
    <form onSubmit={event=>{event.preventDefault();void fromLink();}}>
      <label>{t('קישור למשרה או לעמוד קריירה','Job or careers page link')}
        <input type="url" required dir="ltr" maxLength={1800} value={url} onChange={event=>setUrl(event.target.value)} disabled={busy}/>
      </label>
      <button type="submit" className="gradientButton" disabled={busy||!url.trim()}>{busy?t('טוענים…','Loading…'):t('איתור משרות','Find jobs')}</button>
    </form>
    <p className="muted">{t('בדקו את הפרטים מהמקור ובחרו אילו משרות לשמור כטיוטות.','Review the details from the source and choose which jobs to save as drafts.')}</p>
    <details><summary>{t('ייבוא מקובץ','Import from a file')}</summary>
      <p dir="ltr">source_id, company, source_url, title, location, description, responsibilities, requirements, benefits, department, employment_type, career_url</p>
      <label>{t('CSV או JSON, עד 2MB ועד 200 משרות','CSV or JSON, up to 2 MB and 200 jobs')}
        <input type="file" accept=".csv,.json" disabled={busy} onChange={event=>{
          const file=event.currentTarget.files?.[0];
          event.currentTarget.value='';
          if(file)void fromFile(file);
        }}/>
      </label>
    </details>
    {message&&<p role="status">{message}</p>}
    {drafts.length>0&&<section aria-label={t('תצוגה לפני יבוא','Import preview')}>
      <h3>{t('תצוגה לפני יבוא','Import preview')} · {selected.length}/{drafts.length}</h3>
      {partial&&<p role="status">{t('מוצגות המשרות שנקראו. אפשר לבדוק משרות נוספות באמצעות קישור ישיר.','Showing jobs that could be read. Use direct links to check additional jobs.')}</p>}
      {drafts.map((row,index)=><article className="detailPanel adminJobDraft" key={row.source_url+'-'+index}>
        <label className="taskRow"><input type="checkbox" checked={!excluded.has(index)} disabled={busy} onChange={event=>{
          const keep=event.target.checked;
          setExcluded(current=>{const next=new Set(current);if(keep)next.delete(index);else next.add(index);return next;});
        }}/><b dir="auto">{row.title}</b></label>
        <p dir="auto">{[row.company,row.location].filter(Boolean).join(' · ')}</p>
        {(!row.company||!row.location)&&<p>{t('יש להשלים מעסיק ועיר מתוך המקור כדי לשמור את המשרה.','Fill in the employer and city from the source before saving this job.')}</p>}
        <details><summary>{t('פרטים ועריכה','Details and editing')}</summary>
          <label>{t('שם המשרה','Job title')}<input value={row.title} maxLength={160} disabled={busy} onChange={event=>edit(index,'title',event.target.value)}/></label>
          <label>{t('מעסיק','Employer')}<input value={row.company??''} maxLength={160} disabled={busy} onChange={event=>edit(index,'company',event.target.value)}/></label>
          <label>{t('עיר עבודה','Work city')}<input value={row.location??''} maxLength={180} disabled={busy} onChange={event=>edit(index,'location',event.target.value)}/></label>
          {[['description','תיאור המשרה','Description'],['responsibilities','תחומי אחריות','Responsibilities'],
            ['requirements','דרישות','Requirements'],['benefits','תנאים והטבות','Benefits']].map(([field,he,en])=>
            <label key={field}>{t(he,en)}<textarea value={row[field]??''} rows={3} maxLength={5500} disabled={busy} onChange={event=>edit(index,field,event.target.value)}/></label>)}
          <a href={row.source_url} target="_blank" rel="noreferrer">{t('פתיחת המקור','Open source')}</a>
        </details>
      </article>)}
      <button type="button" className="gradientButton" disabled={busy||!selected.length||!complete||selected.some(row=>!row.title.trim())}
        onClick={()=>void importDrafts()}>{t('יבוא לטיוטות','Import as drafts')}</button>
    </section>}
    <details><summary>{t('היסטוריית יבוא','Import history')}</summary>
      {historyFailed&&<p role="status">{t('היסטוריית הייבוא לא נטענה.','Import history could not be loaded.')}</p>}
      {batches.map(batch=><div className="dataRow" key={batch.id}>
        <bdi>{batch.filename}</bdi>
        <span>{t('נוספו','Added')} {batch.added} · {t('דולגו','Skipped')} {batch.skipped}</span>
        <span>{batch.status==='completed'?t('הושלם','Completed'):batch.status==='failed'?t('נכשל','Failed'):t('ממתין','Pending')}</span>
        <time dateTime={batch.created_at}>{new Date(batch.created_at).toLocaleString(lang==='he'?'he-IL':'en-US')}</time>
      </div>)}
      {!historyFailed&&!batches.length&&<p>{t('אין עדיין היסטוריית ייבוא.','There is no import history yet.')}</p>}
    </details>
  </div>;
}
