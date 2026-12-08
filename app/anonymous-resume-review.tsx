'use client';

import {useEffect, useState} from 'react';
import {db} from '../lib/supabase';
import {type AnonymousResume} from '../lib/anonymous-resume';
import {ResumeContents} from './anonymous-resume';

type QueueItem = AnonymousResume & {revision: string};

export default function AnonymousResumeReview({lang}: {lang: 'he' | 'en'}) {
  const he = lang === 'he';
  const [rows, setRows] = useState<QueueItem[]>([]);
  const [status, setStatus] = useState<'idle'|'loading'|'ready'|'error'>('idle');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (status !== 'loading') return;
    let alive = true;
    void db!.rpc('anonymous_resume_review_queue').then(({data,error}) => {
      if (!alive) return;
      if (error || !Array.isArray(data)) setStatus('error');
      else { setRows(data); setStatus('ready'); }
    });
    return () => { alive = false; };
  }, [status]);

  async function review(revision: string, approve: boolean) {
    setBusy(true);
    try {
      const {error} = await db!.rpc('review_anonymous_resume', {revision,approve});
      if (error) throw error;
      setStatus('loading');
    } catch {
      setStatus('error');
    } finally {
      setBusy(false);
    }
  }

  return <section className="detailPanel anonymousResumeReview">
    <h2>{he ? 'בדיקת קורות חיים לפרסום אנונימי' : 'Review resumes for anonymous publication'}</h2>
    <p>{he ? 'בדקו גם מזהים עקיפים כגון שמות מעסיקים, שמות מוסדות, פרויקטים ייחודיים או תאריכים מדויקים. אם אפשר לזהות את המועמד, החזירו לתיקון.' :
        'Check indirect identifiers too, such as employers, institutions, distinctive projects or exact dates. Return the resume for changes if the candidate could be identified.'}</p>
    <button type="button" onClick={() => setStatus('loading')} disabled={busy || status === 'loading'}>
      {he ? 'טעינת בקשות לפרסום' : 'Load publication requests'}
    </button>
    {status === 'loading' && <p role="status">{he ? 'טוענים בקשות…' : 'Loading requests…'}</p>}
    {status === 'error' && <p role="alert">{he ? 'לא הצלחנו להשלים את הפעולה. טעינו את הרשימה מחדש כדי לבדוק את מצב הבקשה.' :
      'We could not complete the action. Reload the queue to check the current status.'}</p>}
    {status === 'ready' && (rows.length ? rows.map((item,index) => <details key={item.revision}>
      <summary>{he ? 'קורות חיים לבדיקה' : 'Resume to review'} {index+1}</summary>
      <ResumeContents value={item} lang={lang}/>
      <form className="anonymousResumeReviewActions" onSubmit={event => {
        event.preventDefault();
        void review(item.revision,true);
      }}>
        <label className="taskRow"><input type="checkbox" required disabled={busy}/>
          {he ? 'בדקתי את המסמך המלא ואישרתי שאין בו פרטים שמאפשרים לזהות את המועמד.' : 'I checked that the full document contains no details that could identify the candidate.'}
        </label>
        <button className="gradientButton" disabled={busy}>{he ? 'אישור ופרסום' : 'Approve and publish'}</button>
        <button type="button" disabled={busy} onClick={() => void review(item.revision,false)}>
          {he ? 'החזרה לתיקון' : 'Request changes'}
        </button>
      </form>
    </details>) : <p>{he ? 'אין בקשות שממתינות לבדיקה.' : 'No requests are awaiting review.'}</p>)}
  </section>;
}
