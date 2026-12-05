'use client';

import {useRef, useState, type FormEvent} from 'react';
import {db} from '../lib/supabase';
import BulkCandidateImport from './bulk-candidate-import';
import LargeCandidateImport from './large-candidate-import';
import OrganizationMigrationCheck, {migrationSections, type CheckedMigration} from './organization-migration-check';
import UiIcon from './ui-icon';
import styles from './organization-migration.module.css';

const providers = ['Civi', 'Nilosoft', 'Adam Total', 'other'] as const;
type Provider = typeof providers[number];
type Mode = 'choose' | 'spreadsheet' | 'source' | 'check' | 'trial' | 'approved' | 'assisted';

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
  const [checked, setChecked] = useState<CheckedMigration>();
  const [confirmed, setConfirmed] = useState(false);
  const submitting = useRef(false);

  async function approveCopy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!db || !checked || !confirmed || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(false);
    try {
      const result = await db.rpc('approve_civi_copy', {org: org.id, manifest_hash: checked.hash, section_counts: checked.counts});
      if (result.error || !result.data) throw new Error('Approval could not be saved');
      setMode('approved');
    } catch {
      setError(true);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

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
    {mode !== 'choose' && <button type="button" disabled={busy} className={styles.back} onClick={() => {setMode('choose'); setError(false);}}>
      {tr('חזרה לבחירת מסלול', 'Back to import options')}
    </button>}
    {mode === 'choose' && <div className={styles.options}>
      <article>
        <UiIcon name="team"/>
        <h3>{tr('העלאת מאגר מועמדים', 'Import a candidate list')}</h3>
        <p>{tr('בחרו קובץ Excel או CSV, בדקו את התצוגה המקדימה ואשרו את הייבוא.', 'Choose an Excel or CSV file, review the preview and approve the import.')}</p>
        <button type="button" className="gradientButton" onClick={() => setMode('spreadsheet')}>
          {tr('ייבוא מקובץ', 'Import from a file')}
        </button>
      </article>
      <article>
        <UiIcon name="history"/>
        <h3>{tr('מעבר עם היסטוריה ומסמכים', 'Move with history and documents')}</h3>
        <p>{tr('בחרו את מערכת המקור ובדקו אילו כרטיסים, הפניות ומסמכים אפשר להעתיק.', 'Choose your source system and review the records, referrals and documents you can copy.')}</p>
        <button type="button" className="gradientButton" onClick={() => {setMode('source'); setProvider('');}}>
          {tr('התחלת מעבר', 'Start migration')}
        </button>
      </article>
    </div>}
    {mode === 'spreadsheet' && <>
      <LargeCandidateImport org={org.id} kind={org.kind} lang={lang} onSaved={onSaved}/>
      <details>
        <summary>{tr('ייבוא מצומצם עם מסמכי קו״ח', 'Small import with CV documents')}</summary>
        <BulkCandidateImport org={org.id} kind={org.kind} userId={userId} lang={lang} onSaved={onSaved}/>
      </details>
    </>}
    {mode === 'source' && <section className={styles.assisted}>
      <h3>{tr('מאיזו מערכת מעבירים?', 'Which system are you moving from?')}</h3>
      <form onSubmit={e => {e.preventDefault(); if (provider) setMode(provider === 'Civi' ? 'check' : 'assisted');}}>
        <label>{tr('מערכת המקור', 'Current system')}
          <select value={provider} required onChange={e => setProvider(e.target.value as Provider | '')}>
            <option value="" disabled>{tr('בחרו מערכת', 'Select a system')}</option>
            {providers.map(key => <option key={key} value={key}>{key === 'other' ? tr('מערכת אחרת', 'Other system') : key === 'Adam Total' ? tr('אדם טוטאל', 'Adam Total') : key}</option>)}
          </select>
        </label>
        <button className="gradientButton" disabled={!provider}>{tr('המשך', 'Continue')}</button>
      </form>
    </section>}
    {mode === 'check' && <OrganizationMigrationCheck lang={lang} provider="Civi" onHelp={() => setMode('assisted')}
      onPreview={result => {setChecked(result); setConfirmed(false); setError(false); setMode('trial');}}/>}
    {mode === 'trial' && checked && <section className={`${styles.assisted} ${styles.report}`}>
      <h3>{tr('תצוגת ניסיון של מעבר מ־Civi', 'Civi migration trial preview')}</h3>
      <p>{tr('אלה הכמויות בתיקייה שעברה בדיקה. עד כה לא הועתקו רשומות. לפני העתקה בפועל עדיין צריך להשוות לנתוני המקור ולזהות כרטיסים שכבר קיימים בארגון.', 'These are the counts in the checked folder. No records have been copied. Before the transfer, the export still needs to be reconciled with the source and matched to existing organization records.')}</p>
      <dl>{Object.entries(checked.counts).map(([key, count]) => <div key={key}><dt>{tr(...migrationSections[key])}</dt><dd>{count.toLocaleString(lang)}</dd></div>)}</dl>
      <form onSubmit={approveCopy}>
        <label className={styles.confirm}>
          <input type="checkbox" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)}/>
          <span>{tr('בדקתי את הסיכום ואני מורשה לאשר את העתקת הנתונים למאגר הפרטי של הארגון.', 'I reviewed the summary and am authorized to approve copying the data to the organization’s private workspace.')}</span>
        </label>
        <p>{tr('האישור נשמר בשם הארגון. הקבצים לא יועלו והעתקה עדיין לא תתחיל בשלב הזה.', 'Approval is recorded for your organization. Files will not be uploaded and this step does not start the copy.')}</p>
        <button type="submit" className="gradientButton" disabled={!confirmed || busy}>{busy ? tr('שומר את האישור…', 'Saving approval…') : tr('אישור העתקה', 'Approve copy')}</button>
        <button type="button" className={styles.secondary} disabled={busy} onClick={() => setMode('check')}>{tr('חזרה לבדיקת התיקייה', 'Back to export check')}</button>
        {error && <p role="alert">{tr('האישור לא נשמר. בדקו את ההרשאה ונסו שוב.', 'Approval was not saved. Check your permissions and try again.')}</p>}
      </form>
    </section>}
    {mode === 'approved' && <section className={styles.assisted} role="status">
      <h3>{tr('אישור ההעתקה נשמר', 'Copy approval saved')}</h3>
      <p>{tr('הארגון אישר את החבילה שנבדקה. ההעתקה טרם התחילה. השלב הבא הוא אימות הנתונים מול Civi והתאמתם לכרטיסים הקיימים.', 'Your organization approved the checked package. The copy has not started. The next step is to reconcile the package with Civi and match existing records.')}</p>
    </section>}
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
