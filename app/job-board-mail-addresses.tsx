'use client';

import {useState} from 'react';
import {db} from '../lib/supabase';
import {applicationSourceLabel} from '../lib/application-sources.mjs';

type Route = {board:string;label:string;address:string};

export default function JobBoardMailAddresses({jobId,lang}:{jobId:string;lang:'he'|'en'}) {
  const t = (he:string,en:string) => lang==='he' ? he : en;
  const [routes,setRoutes] = useState<Route[]|null>(null);
  const [loading,setLoading] = useState(false);
  const [message,setMessage] = useState('');

  async function load() {
    setLoading(true);
    setMessage('');
    try {
      const token = (await db?.auth.getSession())?.data.session?.access_token;
      if (!token) throw Error();
      const res = await fetch('/api/job-board-mail/addresses?job='+encodeURIComponent(jobId),{
        headers:{Authorization:'Bearer '+token},cache:'no-store',
      });
      if (!res.ok) throw Error();
      setRoutes((await res.json()).addresses);
    } catch {
      setMessage(t('כתובות הקליטה אינן זמינות כרגע.','Intake addresses are currently unavailable.'));
    } finally { setLoading(false); }
  }

  return <details className="organizationJobSharing" onToggle={event=>{
    if (event.currentTarget.open && !routes && !loading) void load();
  }}>
    <summary>{t('כתובות קליטה לפי לוח','Job board intake addresses')}</summary>
    <div className="detailPanel">
      {loading && <p role="status">{t('טוען כתובות קליטה','Loading intake addresses')}</p>}
      {routes?.map(route=><div key={route.board} className="organizationInlineActions">
        <label><bdi>{applicationSourceLabel(route.board,lang)} · <code>{route.board}</code></bdi>
          <input readOnly dir="ltr" value={route.address} onFocus={event=>event.currentTarget.select()}/>
        </label>
        <button type="button" onClick={async ()=>{
          try {
            await navigator.clipboard.writeText(route.address);
            setMessage(t('כתובת הקליטה הועתקה.','Intake address copied.'));
          } catch { setMessage(t('אפשר להעתיק את הכתובת מהשדה.','Copy the address from the field.')); }
        }}>{t('העתקה','Copy')}</button>
      </div>)}
      {message && <p role="status">{message}</p>}
    </div>
  </details>;
}
