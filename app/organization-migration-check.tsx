'use client';

import {useEffect, useRef, useState, type ChangeEvent} from 'react';
import {validateMigrationBundle} from '../lib/migration-bundle.mjs';
import styles from './organization-migration.module.css';

const sections: Record<string, [string, string]> = {
  candidates: ['מועמדים', 'Candidates'],
  staff: ['רכזים ועובדים', 'Recruiters and staff'],
  clients: ['לקוחות', 'Clients'],
  jobs: ['משרות', 'Jobs'],
  referrals: ['הפניות', 'Referrals'],
  events: ['היסטוריה ופעילות', 'History and activity'],
  workHistory: ['ניסיון תעסוקתי', 'Work history'],
  documents: ['מסמכים', 'Documents'],
  originals: ['קובצי מקור', 'Source files'],
};

const issueLabels: Record<string, [string, string]> = {
  missing_original_export: ['חסרים קובצי ייצוא מקוריים', 'Original export files are missing'],
  file_missing_or_changed: ['קובץ חסר או שונה מהעותק המקורי', 'A file is missing or differs from the original'],
  coverage_unverified: ['שלמות הייצוא טרם אומתה', 'Export coverage is unverified'],
  count_mismatch: ['הכמות בקובץ אינה תואמת לכמות הצפויה', 'The file count differs from the expected total'],
  missing_source_id: ['חסר מזהה מקור', 'A source identifier is missing'],
  duplicate_source_id: ['מזהה מקור מופיע יותר מפעם אחת', 'A source identifier appears more than once'],
  invalid_references: ['פורמט הקישורים אינו תקין', 'The reference format is invalid'],
  missing_candidate_link: ['חסר קישור לכרטיס מועמד', 'A link to the candidate record is missing'],
  missing_referral_destination: ['חסר קישור למשרה או ללקוח', 'A job or client link is missing'],
  unresolved_reference: ['הרשומה המקושרת חסרה בייצוא', 'A linked record is missing from the export'],
};

export default function OrganizationMigrationCheck({lang, onHelp}: {lang: 'he' | 'en'; onHelp: () => void}) {
  const tr = (he: string, en: string) => lang === 'he' ? he : en;
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<'manifest' | 'invalid' | ''>('');
  const [report, setReport] = useState<Awaited<ReturnType<typeof validateMigrationBundle>>>();
  useEffect(() => { input.current?.setAttribute('webkitdirectory', ''); }, []);

  async function checkFolder(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.currentTarget.files ?? []);
    if (!selected.length) return;
    event.currentTarget.value = '';
    setBusy(true);
    setError('');
    setReport(undefined);
    try {
      const files = new Map(selected.map(file => [file.webkitRelativePath.split('/').slice(1).join('/'), file]));
      const manifest = files.get('manifest.json');
      if (!manifest) {
        setError('manifest');
        return;
      }
      const hashes = new Map<string, string>();
      const result = await validateMigrationBundle(JSON.parse((await manifest.text()).replace(/^\uFEFF/, '')), async (entry?: {path?: unknown; bytes?: unknown; sha256?: unknown}) => {
        if (typeof entry?.path !== 'string') return false;
        const path = entry.path.replaceAll('\\', '/');
        const file = files.get(path);
        if (!file || !file.size || file.size !== entry.bytes || typeof entry.sha256 !== 'string') return false;
        if (!hashes.has(path)) {
          const bytes = await file.arrayBuffer();
          // Release each file before reading the next one.
          const digest = await crypto.subtle.digest('SHA-256', bytes);
          hashes.set(path, Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join(''));
        }
        return hashes.get(path) === entry.sha256.toLowerCase();
      });
      setReport(result);
    } catch {
      setError('invalid');
    } finally {
      setBusy(false);
    }
  }

  const displayedIssues = new Map<string, {section: string; code: string; count: number}>();
  for (const {section, code} of report?.issues ?? []) {
    const key = section + ':' + code;
    const existing = displayedIssues.get(key);
    if (existing) existing.count++;
    else displayedIssues.set(key, {section, code, count: 1});
  }

  return <section className={styles.assisted} aria-labelledby="migration-folder-check-heading">
    <h3 id="migration-folder-check-heading">{tr('בדיקת תיקיית ייצוא', 'Check export folder')}</h3>
    <p>{tr('בחרו תיקיית ייצוא מוכנה שכוללת את manifest.json ואת קובצי המקור. הבדיקה מתבצעת בדפדפן שלכם, והקבצים נשארים אצלכם.', 'Choose a prepared export folder containing manifest.json and the source files. The check runs in your browser and the files stay on your device.')}</p>
    <label className={styles.file}>
      {tr('בחירת תיקיית הייצוא', 'Select export folder')}
      <input type="file" ref={input} multiple disabled={busy} onChange={checkFolder}/>
    </label>
    {busy && <p role="status">{tr('בודק את הקבצים והקשרים בין הרשומות…', 'Checking the files and links between records…')}</p>}
    {error && <p role="alert">{error === 'manifest'
      ? tr('לא נמצא manifest.json בתיקייה שבחרתם. בחרו בתיקיית הייצוא הראשית או בקשו עזרה בהכנת הייצוא.', 'The selected folder is missing manifest.json. Select the top-level export folder or get help preparing the export.')
      : tr('לא הצלחנו לקרוא את חבילת הייצוא. בדקו שהקבצים זמינים ונסו שוב.', 'We could not read the export package. Make sure the files are accessible and try again.')}</p>}
    {report && <div className={styles.report} aria-live="polite">
      <h4>{report.eligibleForDryRun ? tr('החבילה עברה בדיקה מקדימה', 'Export package passed preflight') : tr('יש פערים בחבילת הייצוא', 'The export package has gaps')}</h4>
      <p>{tr('הבדיקה משווה את הקבצים והקשרים למה שמוצהר בחבילה. כדי לאמת שהייצוא מלא, משווים אותו לנתונים במערכת המקור לפני הייבוא.', 'This check compares files and links with what the package declares. Compare the export against the source system to confirm completeness before importing.')}</p>
      <dl>{Object.entries(report.counts).map(([section, {found, expected}]) => <div key={section}>
        <dt>{tr(...sections[section])}</dt>
        <dd>{expected === null ? found : tr(`${found} מתוך ${expected}`, `${found} of ${expected}`)}</dd>
      </div>)}</dl>
      {displayedIssues.size > 0 && <ul>{Array.from(displayedIssues, ([key, {section, code, count}]) =>
        <li key={key}><strong>{tr(...sections[section])}</strong> · {tr(...issueLabels[code])} ({count})</li>
      )}</ul>}
    </div>}
    <button type="button" className={styles.secondary} onClick={onHelp}>{tr('עזרה בהכנת ייצוא או בביצוע מעבר', 'Get help preparing the export or completing migration')}</button>
  </section>;
}
