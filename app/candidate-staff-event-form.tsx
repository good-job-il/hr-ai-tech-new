'use client';

import {useState} from 'react';
import {db} from '../lib/supabase';

const manualEvents = {
  phone_call: ['שיחה טלפונית', 'Phone call'],
  phone_no_answer: ['לא היה מענה בטלפון', 'No answer by phone'],
  email_sent: ['נשלח מייל למועמד', 'Email sent to candidate'],
  screening_passed: ['עבר סינון ראשוני', 'Passed initial screening'],
  screening_rejected: ['נדחה בסינון ראשוני', 'Rejected in initial screening'],
  candidate_correction: ['תיקון פרטים', 'Record correction'],
} as const;

export const candidateStaffEventLabels: Record<string, readonly [string, string]> = {
  ...manualEvents,
  candidate_created: ['נוצר כרטיס מועמד', 'Candidate record created'],
  candidate_details_updated: ['עודכנו פרטי המועמד', 'Candidate details updated'],
  candidate_summary_updated: ['עודכן התיאור המקצועי', 'Professional headline updated'],
  candidate_languages_updated: ['עודכנו שפות', 'Languages updated'],
  candidate_roles_updated: ['עודכנו תפקידים מבוקשים', 'Desired roles updated'],
  candidate_search_status: ['עודכן מצב חיפוש העבודה', 'Job search status updated'],
};

export const candidateSearchStatuses = {
  unknown: ['לא ידוע', 'Unknown'],
  looking: ['מחפש עבודה', 'Looking'],
  not_looking: ['לא מחפש כעת', 'Not looking'],
  later: ['בהמשך', 'Later'],
} as const;

export default function CandidateStaffEventForm({candidate, lang, jobs, onSaved, onCancel}: {
  candidate: string;
  lang: 'he' | 'en';
  jobs: {key: string; label: string}[];
  onSaved: () => void;
  onCancel: () => void;
}) {
  const he = lang==='he';
  const t = (hebrew: string, english: string) => he ? hebrew : english;
  const [kind, setKind] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  return <form className="activityNoteForm" onSubmit={async e => {
    e.preventDefault();
    if (!db || !kind || busy) return;
    const fields = new FormData(e.currentTarget);
    setBusy(true);
    setError(false);
    try {
      const {error} = await db.rpc('log_candidate_staff_event', {
        candidate, event_kind: kind, note: fields.get('note'), vacancy: fields.get('job') || null,
      });
      if (error) setError(true);
      else onSaved();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }}>
    <label>{t('סוג הפעילות', 'Activity type')}
      <select required value={kind} disabled={busy} onChange={e => setKind(e.target.value)}>
        <option value="">{t('בחירת סוג פעילות', 'Choose activity type')}</option>
        {Object.entries(manualEvents).map(([value, label]) => <option key={value} value={value}>{t(label[0],label[1])}</option>)}
      </select>
    </label>
    {jobs.length>0 && <label>{t('משרה קשורה, אם רלוונטי', 'Related job, if applicable')}
      <select name="job" disabled={busy}>
        <option value="">{t('ללא שיוך למשרה', 'No related job')}</option>
        {jobs.map(job => <option key={job.key} value={job.key}>{job.label}</option>)}
      </select>
    </label>}
    <label>{t('פרטים', 'Details')}<textarea name="note" maxLength={4000} disabled={busy}/></label>
    <small>{t('התיעוד נשמר לצוות בלבד. אם בחרתם מייל, רשמו מייל שכבר נשלח.', 'Activity is recorded for staff only. Select email to record an email already sent.')}</small>
    <div>
      <button className="gradientButton" disabled={!kind || busy}>{t('שמירת פעילות','Save activity')}</button>
      <button type="button" onClick={onCancel} disabled={busy}>{t('ביטול','Cancel')}</button>
    </div>
    {error && <p role="alert">{t('הפעילות לא נשמרה. בדקו את ההרשאות ונסו שוב.','Activity was not saved. Check your permissions and try again.')}</p>}
  </form>;
}
