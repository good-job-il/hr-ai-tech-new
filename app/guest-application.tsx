'use client';

import {useRef,useState,type FormEvent} from 'react';
import {db} from '../lib/supabase';
import {applicationReceipt} from '../lib/candidate-application-status.mjs';
import {jobApplicationSource} from '../lib/application-sources.mjs';
import type {Job} from './models';

type Receipt = {id:string; token:string; email:string};
const receiptKey='hh-guest-applications';

function savedReceipts():Receipt[] {
  try {
    const value:unknown=JSON.parse(localStorage.getItem(receiptKey)??'[]');
    return Array.isArray(value)?value.filter(item=>item&&typeof item.id==='string'&&typeof item.token==='string'&&typeof item.email==='string'):[];
  } catch {return [];}
}

function saveReceipts(receipts:Receipt[]) {
  try {localStorage.setItem(receiptKey,JSON.stringify(receipts));} catch {}
}

export async function claimGuestApplications(email:string) {
  let complete=true;
  for (const receipt of savedReceipts().filter(item=>item.email===email.trim().toLowerCase())) {
    try {
      const result=await db!.rpc('claim_guest_application',{application:receipt.id,receipt:receipt.token});
      if(result.data===true)saveReceipts(savedReceipts().filter(item=>item.id!==receipt.id));
      else complete=false;
    } catch {complete=false;}
  }
  return complete;
}

function encodeFile(file:File):Promise<string> {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onerror=()=>reject(reader.error);
    reader.onload=()=>resolve(String(reader.result).split(',')[1]);
    reader.readAsDataURL(file);
  });
}

export default function GuestApplication({job,lang,onSignIn,onAccount}:{job:Job;lang:'he'|'en';onSignIn:()=>void;onAccount:(email:string)=>void}) {
  const tr=(he:string,en:string)=>lang==='he'?he:en;
  const [email,setEmail]=useState('');
  const [sent,setSent]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const pending=useRef<{email:string; token:string}|null>(null);

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!db||busy)return;
    const file=new FormData(event.currentTarget).get('cv');
    setError('');
    if(!(file instanceof File)||file.size<5||file.size>5242880){
      setError(tr('יש לצרף קורות חיים בפורמט PDF עד 5MB.','Attach a PDF CV up to 5 MB.'));
      return;
    }
    const address=email.trim().toLowerCase();
    if(pending.current?.email!==address)pending.current={email:address,token:crypto.randomUUID()};
    const {token}=pending.current;
    setBusy(true);
    try {
      if(await file.slice(0,5).text()!=='%PDF-')throw new Error('INVALID_GUEST_CV');
      const submission={vacancy:job.id,contact_email:address,cv_base64:await encodeFile(file),receipt:token};
      const source=jobApplicationSource(job,window.location.href);
      const result=source==='whatsapp'
        ? await db.rpc('submit_whatsapp_application',submission)
        : await db.rpc('submit_guest_application',{...submission,is_external:!!job.external});
      if(result.error||!result.data)throw result.error??new Error('Missing receipt');
      saveReceipts([...savedReceipts().filter(item=>item.id!==result.data),{id:result.data,token,email:address}]);
      setSent(true);
    } catch(error) {
      const reason=(error as {message?:string})?.message;
      setError(reason==='INVALID_GUEST_CV'?tr('יש לצרף קורות חיים בפורמט PDF עד 5MB.','Attach a PDF CV up to 5 MB.'):
        reason==='JOB_UNAVAILABLE'?tr('המשרה אינה זמינה עוד להגשה.','This job is no longer accepting applications.'):
        reason==='GUEST_RATE_LIMIT'?tr('יש עומס בהגשות. כדאי לנסות שוב בעוד כמה דקות.','There are too many submissions right now. Try again in a few minutes.'):
        tr('לא הצלחנו לאשר את קבלת המועמדות. אפשר לנסות שוב.','We could not confirm your application was received. You can try again.'));
    } finally {setBusy(false);}
  }

  if(sent)return <div className="workflowNext">
    <strong role="status">{applicationReceipt(!!job.external,lang)}</strong>
    <p>{tr('אפשר לפתוח חשבון כדי לשמור את קורות החיים ולעקוב אחרי ההגשה.','You can create an account to keep your CV and track this application.')}</p>
    <button type="button" onClick={()=>onAccount(email.trim().toLowerCase())}>{tr('יצירת חשבון למעקב','Create an account to track')}</button>
  </div>;

  return <form onSubmit={submit}>
    <p>{tr('אפשר להגיש עם כתובת מייל וקורות חיים.','Apply with your email address and CV.')}</p>
    {job.external&&<p>{tr('ההגשה תישמר לטיפול צוות הפלטפורמה. היא לא תישלח אוטומטית למעסיק.','The platform team will receive your application. It will not be sent automatically to the employer.')}</p>}
    <label>{tr('כתובת מייל','Email address')}<input type="email" autoComplete="email" dir="ltr" maxLength={254} required value={email} onChange={event=>setEmail(event.target.value)} disabled={busy}/></label>
    <label>{tr('קורות חיים (PDF עד 5MB)','CV (PDF up to 5 MB)')}<input name="cv" type="file" accept="application/pdf,.pdf" required disabled={busy}/></label>
    {error&&<p role="alert">{error}</p>}
    <div className="detailSecondaryActions">
      <button className="gradientButton" disabled={!db||busy}>{busy?tr('שולח מועמדות…','Sending application…'):tr('שליחת מועמדות כאורח','Submit as guest')}</button>
      <button type="button" disabled={busy} onClick={onSignIn}>{tr('כניסה לחשבון קיים','Sign in to an existing account')}</button>
    </div>
  </form>;
}
