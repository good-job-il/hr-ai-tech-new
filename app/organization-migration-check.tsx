'use client';

import {useEffect, useRef, useState, type ChangeEvent} from 'react';
import {validateMigrationBundle} from '../lib/migration-bundle.mjs';
import styles from './organization-migration.module.css';

export const migrationSections: Record<string, [string, string]> = {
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

export type CheckedMigration = {hash: string; counts: Record<string, number>};

async function sha256(bytes: ArrayBuffer) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

export default function OrganizationMigrationCheck({lang, onHelp, provider, onPreview}: {
  lang: 'he' | 'en'; onHelp: () => void; provider?: 'Civi'; onPreview?: (checked: CheckedMigration) => void;
}) {
  const tr = (he: string, en: string) => lang === 'he' ? he : en;
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<'manifest' | 'invalid' | 'provider' | ''>('');
  const [report, setReport] = useState<Awaited<ReturnType<typeof validateMigrationBundle>>>();
  const [checked, setChecked] = useState<CheckedMigration>();
  useEffect(() => { input.current?.setAttribute('webkitdirectory', ''); }, []);

  async function checkFolder(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.currentTarget.files ?? []);
    if (!selected.length) return;
    event.currentTarget.value = '';
    setBusy(true);
    setError('');
    setReport(undefined);
    setChecked(undefined);
    try {
      const files = new Map(selected.map(file => [file.webkitRelativePath.split('/').slice(1).join('/'), file]));
      const manifest = files.get('manifest.json');
      if (!manifest) {
        setError('manifest');
        return;
      }
      const manifestBytes = await manifest.arrayBuffer();
      const manifestData = JSON.parse(new TextDecoder().decode(manifestBytes));
      if (provider && (typeof manifestData?.provider !== 'string' || manifestData.provider.toLowerCase() !== provider.toLowerCase())) {
        setError('provider');
        return;
      }
      const hashes = new Map<string, string>();
      const result = await validateMigrationBundle(manifestData, async (entry?: {path?: unknown; bytes?: unknown; sha256?: unknown}) => {
        if (typeof entry?.path !== 'string') return false;
        const path = entry.path.replaceAll('\\', '/');
        const file = files.get(path);
        if (!file || !file.size || file.size !== entry.bytes || typeof entry.sha256 !== 'string') return false;
        if (!hashes.has(path)) {
          hashes.set(path, await sha256(await file.arrayBuffer()));
        }
        return hashes.get(path) === entry.sha256.toLowerCase();
      });
      if (onPreview && result.eligibleForDryRun) {
        setChecked({hash: await sha256(manifestBytes), counts: Object.fromEntries(Object.entries(result.counts).map(([key, count]) => [key, count.found]))});
      }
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
    <p>{tr('בחרו את תיקיית הייצוא המלאה, כדי לבדוק אילו כרטיסים, הפניות ומסמכים כלולים. הקבצים נשארים במכשיר שלכם בשלב הבדיקה.', 'Choose the full export folder to check which records, referrals and documents are included. The files stay on your device during this check.')}</p>
    <label className={styles.file}>
      {tr('בחירת תיקיית הייצוא', 'Select export folder')}
      <input type="file" ref={input} multiple disabled={busy} onChange={checkFolder}/>
    </label>
    {busy && <p role="status">{tr('בודק את הקבצים והקשרים בין הרשומות…', 'Checking the files and links between records…')}</p>}
    {error && <p role="alert">{error === 'manifest'
      ? tr('חסר קובץ הבקרה של הייצוא המלא. אם יש לכם רק Excel או CSV, אפשר לייבא רשימת מועמדים או לבקש עזרה בהכנת ההיסטוריה והמסמכים.', 'The full export checklist is missing. With an Excel or CSV file, you can import a candidate list or get help preparing the history and documents.')
      : error === 'provider'
        ? tr('התיקייה שנבחרה אינה חבילת ייצוא של Civi. בחרו את התיקייה שהוכנה למעבר מ־Civi.', 'The selected folder is not a Civi export package. Choose the folder prepared for the Civi migration.')
        : tr('לא הצלחנו לקרוא את חבילת הייצוא. בדקו שהקבצים זמינים ונסו שוב.', 'We could not read the export package. Make sure the files are accessible and try again.')}</p>}
    {report && <div className={styles.report} aria-live="polite">
      <h4>{report.eligibleForDryRun ? tr('החבילה עברה בדיקה מקדימה', 'Export package passed preflight') : tr('יש פערים בחבילת הייצוא', 'The export package has gaps')}</h4>
      <p>{tr('הבדיקה משווה את הקבצים והקשרים למה שמוצהר בחבילה. כדי לאמת שהייצוא מלא, משווים אותו לנתונים במערכת המקור לפני הייבוא.', 'This check compares files and links with what the package declares. Compare the export against the source system to confirm completeness before importing.')}</p>
      <dl>{Object.entries(report.counts).map(([section, {found, expected}]) => <div key={section}>
        <dt>{tr(...migrationSections[section])}</dt>
        <dd>{expected === null ? found : tr(`${found} מתוך ${expected}`, `${found} of ${expected}`)}</dd>
      </div>)}</dl>
      {displayedIssues.size > 0 && <ul>{Array.from(displayedIssues, ([key, {section, code, count}]) =>
        <li key={key}><strong>{tr(...migrationSections[section])}</strong> · {tr(...issueLabels[code])} ({count})</li>
      )}</ul>}
    </div>}
    {checked && onPreview && <button type="button" className="gradientButton" onClick={() => onPreview(checked)}>{tr('המשך לתצוגת ניסיון', 'Continue to trial preview')}</button>}
    <button type="button" className={styles.secondary} onClick={onHelp}>{tr('עזרה בהכנת ייצוא או בביצוע מעבר', 'Get help preparing the export or completing migration')}</button>
  </section>;
}
