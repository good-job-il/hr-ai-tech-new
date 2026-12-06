'use client';

import {useRef, useState, type FormEvent} from 'react';
import {db} from '../lib/supabase';
import BulkCandidateImport from './bulk-candidate-import';
import LargeCandidateImport from './large-candidate-import';
import OrganizationMigrationCheck from './organization-migration-check';
import CiviCandidateImport from './civi-candidate-import';
import UiIcon from './ui-icon';
import styles from './organization-migration.module.css';

const providers = ['Civi', 'Nilosoft', 'Adam Total', 'other'] as const;
type Provider = typeof providers[number];
type Mode = 'choose' | 'spreadsheet' | 'check' | 'civi' | 'assisted';
const civiPilotOrg = '9ebb58cd-1ebb-41bd-9b6f-07883551cac9';

export default function OrganizationMigration({org, userId, lang, onSaved}: {
  org: {id: string; kind: string};
  userId: string;
  lang: 'he' | 'en';
  onSaved: () => void;
}) {
  const tr = (he: string, en: string) => lang === 'he' ? he : en;
  const [mode, setMode] = useState<Mode>('choose');
  const [provider, setProvider] = useState<Provider | ''>('');
  const [otherSystem, setOtherSystem] = useState('');
  const [requestSent, setRequestSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const submitting = useRef(false);

  async function requestMigration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!db || !provider || (provider === 'other' && !otherSystem.trim()) || submitting.current || requestSent) return;
    submitting.current = true;
    setBusy(true);
    setError(false);
    try {
      const source = provider === 'other' ? otherSystem.trim() : provider;
      const {error: saveError} = await db.from('support_tickets').insert({
        user_id: userId,
        category: 'help',
        subject: tr('בקשת מעבר ממערכת גיוס', 'Recruitment system migration request') + ' · ' + source,
        body: tr(
          'מבקשים לתאם מעבר שכולל מועמדים, היסטוריה, הפניות ומסמכים. נא לעדכן אילו קובצי יצוא נדרשים ואיך להעביר אותם בצורה מאובטחת.',
          'Please coordinate a transfer of candidates, history, referrals and documents. Confirm which export files are needed and how to transfer them securely.',
        ) + '\n\n' + tr('מזהה הארגון', 'Organization ID') + ' ' + org.id,
      });
      if (saveError) throw saveError;
      setRequestSent(true);
    } catch {
      setError(true);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return <section className={styles.root} aria-labelledby="organization-migration-heading">
    <h2 id="organization-migration-heading">{tr('מעבר וייבוא נתונים', 'Migration and data import')}</h2>
    {mode !== 'choose' && <button type="button" disabled={busy} className={styles.back} onClick={() => setMode('choose')}>
      {tr('חזרה לבחירת מסלול', 'Back to import options')}
    </button>}
    {mode === 'choose' && <div className={styles.options}>
      {org.id===civiPilotOrg&&<article className={styles.primaryOption}>
        <UiIcon name="history"/>
        <h3>{tr('ייבוא מועמד מ־Civi', 'Import a candidate from Civi')}</h3>
        <p>{tr('העבירו מועמד אחד למאגר הפרטי עם ההיסטוריה, ההפניות והמסמכים. קורות חיים ממותגים יישמרו לצד המקור.', 'Copy one candidate to the private pool with their history, referrals and documents. A branded CV is saved alongside the original.')}</p>
        <div className={styles.primaryAction}>
          <button type="button" className="gradientButton" onClick={() => setMode('civi')}>
            {tr('בחירת תיקיית ייצוא מ־Civi','Select a Civi export folder')}
          </button>
          <small>{tr('נדרשת תיקיית ייצוא מוכנה. תוכלו לבדוק מה כלול לפני האישור.', 'A prepared export folder is required. Review its contents before approving the import.')}</small>
        </div>
      </article>}
      <article>
        <UiIcon name="team"/>
        <h3>{tr('ייבוא רשימת מועמדים', 'Import a candidate list')}</h3>
        <p>{tr('בחרו קובץ Excel או CSV, בדקו את התצוגה המקדימה ואשרו את הייבוא.', 'Choose an Excel or CSV file, review the preview and approve the import.')}</p>
        <button type="button" className={styles.outlineAction} onClick={() => setMode('spreadsheet')}>
          {tr('ייבוא מ־Excel או CSV', 'Import from Excel or CSV')}
        </button>
      </article>
      <details className={styles.moreOptions}>
        <summary>{tr('אפשרויות נוספות להעברת נתונים','More migration options')}</summary>
        <div>
          <button type="button" className={styles.secondary} onClick={() => setMode('check')}>
            {tr('בדיקת תיקיית ייצוא לפני מעבר', 'Check an export folder before migrating')}
          </button>
          <button type="button" className={styles.secondary} onClick={() => setMode('assisted')}>
            {tr('עזרה בהכנת ייצוא', 'Get help preparing an export')}
          </button>
        </div>
      </details>
    </div>}
    {mode === 'spreadsheet' && <>
      <LargeCandidateImport org={org.id} kind={org.kind} lang={lang} onSaved={onSaved}/>
      <details>
        <summary>{tr('ייבוא מצומצם עם מסמכי קו״ח', 'Small import with CV documents')}</summary>
        <BulkCandidateImport org={org.id} kind={org.kind} userId={userId} lang={lang} onSaved={onSaved}/>
      </details>
    </>}
    {mode==='civi'&&<CiviCandidateImport org={org.id} lang={lang} onSaved={onSaved}/>}
    {mode === 'check' && <OrganizationMigrationCheck lang={lang} onHelp={() => setMode('assisted')}/>}
    {mode === 'assisted' && <section className={styles.assisted}>
      <h3>{tr('מעבר עם היסטוריה ומסמכים', 'Move with history and documents')}</h3>
      {requestSent ? <div role="status">
        <p>{tr('בקשת המעבר נשמרה. אפשר לעקוב אחריה בפניות שלי.', 'Your migration request was saved. Follow it under My requests.')}</p>
        <a className="outlineButton" href="/?view=support">{tr('לפניות שלי', 'My requests')}</a>
      </div> : <form onSubmit={requestMigration}>
        <p>{tr('הצוות יבדוק מה אפשר להעביר מהמערכת שבחרתם ואיך להעביר את הקבצים. בשלב הזה בוחרים רק את מערכת המקור.', 'The team will review what can be transferred and how to collect the files. At this step, just select your current system.')}</p>
        <label>{tr('מערכת המקור', 'Current system')}
          <select value={provider} required disabled={busy} onChange={e => setProvider(e.target.value as Provider | '')}>
            <option value="" disabled>{tr('בחרו מערכת', 'Select a system')}</option>
            {providers.map(key => <option key={key} value={key}>{key === 'other' ? tr('מערכת אחרת','Other system') : key === 'Adam Total' ? tr('אדם טוטאל', 'Adam Total') : key}</option>)}
          </select>
        </label>
        {provider === 'other' && <label>{tr('שם המערכת', 'System name')}
          <input value={otherSystem} required maxLength={80} disabled={busy} onChange={e=>setOtherSystem(e.target.value)}/>
        </label>}
        <button type="submit" className="gradientButton" disabled={!provider || (provider === 'other' && !otherSystem.trim()) || busy}>
          {busy ? tr('שומר בקשה...', 'Saving request...') : tr('פתיחת בקשת מעבר', 'Submit migration request')}
        </button>
        {error && <p role="alert">{tr('שמירת הבקשה נכשלה. נסו שוב.', 'The request could not be saved. Try again.')}</p>}
      </form>}
    </section>}
  </section>;
}
