'use client';

import dynamic from 'next/dynamic';
import {useEffect,useRef,useState} from 'react';
import {db} from '../lib/supabase';

const PdfViewer=dynamic(()=>import('./pdf-document-viewer'),{ssr:false});

export default function GuestApplicationCv({id,lang}:{id:string;lang:'he'|'en'}) {
  const he=lang==='he';
  const [url,setUrl]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  const active=useRef(false);
  useEffect(()=>{
    active.current=true;
    return()=>{active.current=false;};
  },[]);
  useEffect(()=>()=>{if(url)URL.revokeObjectURL(url);},[url]);

  async function open() {
    if(url){setUrl('');return;}
    if(!db||busy)return;
    setBusy(true);
    setError(false);
    try {
      const result=await db.rpc('read_guest_application_cv',{application:id});
      if(!active.current)return;
      if(result.error||!result.data)throw new Error('CV unavailable');
      const bytes=Uint8Array.from(atob(result.data),character=>character.charCodeAt(0));
      setUrl(URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})));
    } catch {if(active.current)setError(true);}
    finally {if(active.current)setBusy(false);}
  }

  return <div>
    <button type="button" disabled={busy} onClick={()=>void open()}>{url?(he?'סגירת קורות החיים':'Close CV'):(he?'פתיחת קורות החיים מההגשה':'Open CV from application')}</button>
    {error&&<p role="status">{he?'לא ניתן לפתוח את הקובץ כרגע.':'Unable to open the CV right now.'}</p>}
    {url&&<PdfViewer url={url} label={he?'קורות חיים מההגשה':'CV from application'} lang={lang}/>}
  </div>;
}
