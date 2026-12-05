'use client';

import {useEffect, useState} from 'react';
import {db} from '../lib/supabase';
import {withoutNiqqud} from '../lib/hebrew-text.mjs';

export const candidateSearchStatuses = {
  unknown: ['לא ידוע', 'Unknown'],
  looking: ['מחפש עבודה', 'Looking'],
  not_looking: ['לא מחפש כעת', 'Not looking'],
  later: ['בהמשך', 'Later'],
} as const;

type StatusKey = keyof typeof candidateSearchStatuses;
type Language = 'he' | 'en';
export type CandidateStatusNames = Partial<Record<StatusKey, string>>;

export function candidateStatusLabel(status: string, lang: Language, names: CandidateStatusNames = {}) {
  const key = status as StatusKey;
  return names[key] ?? candidateSearchStatuses[key]?.[lang==='he'?0:1] ?? status;
}

export function useCandidateStatusNames(org: string | undefined, lang: Language) {
  const [result, setResult] = useState<{org: string; lang: Language; names: CandidateStatusNames}>();
  useEffect(() => {
    if (!org || !db) return;
    const controller = new AbortController();
    void db.rpc('candidate_status_names',{org,language_code:lang}).abortSignal(controller.signal).then(({data,error})=>{
      if (!error && !controller.signal.aborted) setResult({org,lang,names:data??{}});
    });
    return () => controller.abort();
  },[org,lang]);
  const names = result?.org===org && result?.lang===lang ? result.names : undefined;
  return {names, update: (key: StatusKey, label: string) => {
    if (org) setResult({org,lang,names:{...names,[key]:label||undefined}});
  }};
}

export default function CandidateSearchStatus({org,candidate,lang,value,canRename,onSaved}: {
  org: string; candidate: string; lang: Language; value: string; canRename: boolean; onSaved: () => void;
}) {
  const t = (he: string, en: string) => lang==='he'?he:en;
  const {names,update} = useCandidateStatusNames(org,lang);
  const [status,setStatus] = useState(value);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [renameKey,setRenameKey] = useState<StatusKey>('looking');
  const currentLabel = candidateStatusLabel(renameKey,lang,names);

  return <section aria-label={t('מצב חיפוש עבודה','Job search status')}>
    <form onSubmit={async e=>{
      e.preventDefault();
      if (!db || busy) return;
      setBusy(true);
      setMessage('');
      try {
        const {error}=await db.rpc('set_candidate_search_status',{candidate,new_status:status});
        if (error) throw error;
        setMessage(t('הסטטוס נשמר','Status saved'));
        onSaved();
      } catch { setMessage(t('הסטטוס לא נשמר','Status could not be saved')); }
      finally { setBusy(false); }
    }}>
      <label>{t('מצב חיפוש עבודה','Job search status')}
        <select value={status} onChange={e=>setStatus(e.target.value)} disabled={busy}>
          {Object.keys(candidateSearchStatuses).map(key=><option key={key} value={key}>{candidateStatusLabel(key,lang,names)}</option>)}
        </select>
      </label>
      <button disabled={busy||status===value}>{t('שמירת סטטוס','Save status')}</button>
    </form>
    {message&&<p role="status">{message}</p>}
    {canRename&&<details>
      <summary>{t('שמות הסטטוסים בארגון','Organization status names')}</summary>
      <form key={lang+renameKey+currentLabel} onSubmit={async e=>{
        e.preventDefault();
        if (!db || busy || !names) return;
        const label=withoutNiqqud(String(new FormData(e.currentTarget).get('label')??'').trim());
        setBusy(true);
        setMessage('');
        try {
          const {error}=await db.rpc('rename_candidate_status',{org,new_status:renameKey,language_code:lang,new_label:label});
          if (error) throw error;
          update(renameKey,label);
          setMessage(t('שם הסטטוס עודכן בארגון','Organization status name updated'));
        } catch { setMessage(t('שם הסטטוס לא נשמר','Status name could not be saved')); }
        finally { setBusy(false); }
      }}>
        <label>{t('סטטוס לשינוי שם','Status to rename')}
          <select value={renameKey} disabled={busy} onChange={e=>setRenameKey(e.target.value as StatusKey)}>
            {Object.keys(candidateSearchStatuses).map(key=><option key={key} value={key}>{candidateStatusLabel(key,lang,names)}</option>)}
          </select>
        </label>
        <label>{t('שם הסטטוס בשפה הנוכחית','Status name in the current language')}
          <input name="label" defaultValue={currentLabel} maxLength={80} disabled={busy||!names}/>
        </label>
        <small>{t('כדי לחזור לשם המקורי, השאירו את השדה ריק ושמרו.','Leave the field empty and save to restore the default label.')}</small>
        <button disabled={busy||!names}>{t('שמירת שם הסטטוס','Save status name')}</button>
      </form>
    </details>}
  </section>;
}
