'use client';

import {useState} from 'react';
import {jobShare} from '../lib/job-sharing.mjs';
import type {OrganizationJob} from './models';
import UiIcon from './ui-icon';

export default function OrganizationJobSharing({job,lang}:{job:OrganizationJob;lang:'he'|'en'}) {
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const [message,setMessage]=useState('');
  const {url,channels}=jobShare(job,{lang});
  const linkedin=channels.find(channel=>channel.id==='linkedin')!;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setMessage(t('קישור המשרה הועתק.','Job link copied.'));
    } catch {
      setMessage(t('אפשר להעתיק את הקישור מהשדה למטה.','Copy the link from the field below.'));
    }
  }

  return <details className="organizationJobSharing">
    <summary><UiIcon name="share" size={18}/>{t('שיתוף משרה','Share job')}</summary>
    <div className="detailPanel">
      <label>{t('קישור למשרה באתר','Public job link')}<input dir="ltr" value={url} onFocus={event=>event.currentTarget.select()} readOnly/></label>
      <div className="organizationInlineActions">
        <button type="button" onClick={()=>void copyLink()}>{t('העתקת קישור','Copy link')}</button>
        <a className="outlineButton" href={linkedin.url} target="_blank" rel="noopener noreferrer">{t('שיתוף ב־LinkedIn','Share on LinkedIn')}</a>
      </div>
      {message&&<p role="status">{message}</p>}
    </div>
  </details>;
}
