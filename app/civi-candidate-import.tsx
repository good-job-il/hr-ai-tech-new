'use client';

import {useEffect,useRef,useState,type ChangeEvent} from 'react';
import {db} from '../lib/supabase';
import {civiPackageLimit,civiPackagePath,inspectCiviPackage} from '../lib/civi-single-package.mjs';
import styles from './organization-migration.module.css';

type Checked = {
  preview: Awaited<ReturnType<typeof inspectCiviPackage>>;
  manifest: string;
  files: Map<string, File>;
};

export default function CiviCandidateImport({org,lang,onSaved}:{
  org:string; lang:'he'|'en'; onSaved:()=>void;
}) {
  const tr = (he:string,en:string) => lang==='he'?he:en;
  const picker = useRef<HTMLInputElement>(null);
  const [checked,setChecked] = useState<Checked>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [receipt,setReceipt] = useState<{events:number; documents:number; replayed:boolean}>();
  useEffect(()=>{picker.current?.setAttribute('webkitdirectory','')},[]);

  async function select(event:ChangeEvent<HTMLInputElement>) {
    const selected = [...(event.currentTarget.files??[])];
    event.currentTarget.value='';
    if (!selected.length) return;
    setChecked(undefined);setReceipt(undefined);setError('');setBusy(true);
    try {
      const files = new Map<string, File>();
      for (const file of selected) {
        const path = civiPackagePath(file.webkitRelativePath.split('/').slice(1).join('/'));
        if (!path || files.has(path)) throw Error('invalid_package');
        files.set(path,file);
      }
      const manifestFile = files.get('manifest.json');
      if (!manifestFile || manifestFile.size>800_000) throw Error('invalid_package');
      const manifest = (await manifestFile.text()).replace(/^\uFEFF/,'');
      const hashes = new Map<string,string>();
      const referenced = new Map<string,File>();
      const preview = await inspectCiviPackage(JSON.parse(manifest),async(entry:{path?:unknown;bytes?:unknown;sha256?:unknown})=>{
        const path = civiPackagePath(entry?.path);
        const file = path ? files.get(path) : undefined;
        if (!path || path==='manifest.json' || !file?.size || file.size!==entry.bytes ||
          typeof entry.sha256!=='string') return false;
        if (!hashes.has(path)) {
          const hashed = await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
          hashes.set(path,Array.from(new Uint8Array(hashed),byte=>byte.toString(16).padStart(2,'0')).join(''));
        }
        if(hashes.get(path)!==entry.sha256.toLowerCase()) return false;
        referenced.set(path,file);
        return true;
      });
      const total = [...referenced.values()].reduce((sum,file)=>sum+file.size,manifestFile.size);
      if (total>civiPackageLimit-32_000) throw Error('too_large');
      setChecked({preview,manifest,files:referenced});
    } catch(e) {
      setError(e instanceof Error && e.message==='too_large'?'too_large':'invalid_package');
    } finally {setBusy(false)}
  }

  async function copy() {
    if (!db || !checked || busy) return;
    setBusy(true);setError('');
    try {
      const {data} = await db.auth.getSession();
      if (!data.session) {setError('unauthenticated');return}
      const form = new FormData();
      form.append('manifest',checked.manifest);
      for (const [path,file] of checked.files) form.append(`file:${path}`,file);
      const result = await fetch('/api/import/civi',{method:'POST',body:form,headers:{
        Authorization:`Bearer ${data.session.access_token}`,'X-HR-AI-Organization':org,
      }});
      const saved = await result.json().catch(()=>null);
      if (!result.ok || !saved) {setError(saved?.code??(result.status===413?'too_large':'import_failed'));return}
      setReceipt(saved);setChecked(undefined);onSaved();
    } catch {setError('import_failed')}
    finally {setBusy(false)}
  }

  const errors:Record<string,string> = {
    invalid_package:tr('החבילה חסרה או לא תואמת למבנה הנדרש. נדרשים קובצי המקור, מזהי הרשומות וקובץ קורות חיים ב־PDF, ב־Word או בטקסט.', 'The package is incomplete or invalid. Include the source files, record identifiers and a PDF, Word or plain-text CV.'),
    too_large:tr('החבילה גדולה מ־4 מגה־בייט.', 'The package exceeds 4 MB.'),
    changed_snapshot:tr('המועמד כבר יובא מחבילה אחרת. נדרשת בדיקה לפני ייבוא גרסה שונה של ההיסטוריה.', 'This candidate was imported from a different package. Review is required before importing a different history snapshot.'),
    previous_import:tr('למועמד יש ייבוא קודם מ־Civi. לא בוצע ייבוא נוסף.', 'This candidate already has a Civi import. No additional import was performed.'),
    contact_conflict:tr('נמצאו פרטי קשר מתנגשים במאגר. בדקו את הכרטיסים לפני הייבוא.', 'Contact details conflict with records in the pool. Review the candidate records before importing.'),
    not_permitted:tr('אין הרשאה לייבוא Civi למאגר הזה.', 'You do not have permission to import Civi records into this pool.'),
    unauthenticated:tr('יש להתחבר שוב כדי לייבא.', 'Sign in again to import the candidate.'),
  };
  return <section className={styles.assisted} aria-labelledby="civi-single-import-heading">
    <h3 id="civi-single-import-heading">{tr('ייבוא מועמד אחד מ־Civi','Import one candidate from Civi')}</h3>
    <p>{tr('בחרו תיקיית ייצוא מוכנה עם manifest.json וקובצי המקור. בדקו את הכמויות מול הכרטיס ב־Civi ואשרו העתקה למאגר הפרטי של הארגון.','Choose a prepared export folder with manifest.json and the source files. Compare the counts with the Civi card and approve copying to the private organization pool.')}</p>
    <label className={styles.file}>{tr('בחירת תיקיית מועמד','Select the candidate folder')}
      <input type="file" ref={picker} multiple disabled={busy} onChange={select}/>
    </label>
    {busy&&<p role="status">{tr('בודק ומכין את הייבוא…','Checking and preparing the import…')}</p>}
    {error&&<p role="alert">{errors[error]??tr('לא ניתן להשלים את הייבוא כרגע. אפשר לנסות שוב עם אותה חבילה.','The import could not be completed. You can retry with the same package.')}</p>}
    {checked&&<div className={styles.report}>
      <h4 dir="auto">{checked.preview.fullName}</h4><dl>
        <div><dt>{tr('אירועים','Events')}</dt><dd>{checked.preview.counts.events}</dd></div>
        <div><dt>{tr('הפניות היסטוריות','Historical referrals')}</dt><dd>{checked.preview.counts.referrals}</dd></div>
        <div><dt>{tr('רשומות ניסיון','Work history records')}</dt><dd>{checked.preview.counts.work}</dd></div>
        <div><dt>{tr('מסמכי מקור','Original documents')}</dt><dd>{checked.preview.counts.documents}</dd></div>
      </dl>
      <p>{tr('ההפניות יופיעו בהיסטוריה בלבד.','Referrals will appear in the history.')}</p>
      <p>{checked.preview.files.some(file=>file.primaryCv&&file.extension==='pdf')
        ?tr('ה־PDF המקורי יישמר. אפשר להפיק עותק ממותג מהכרטיס.','The original PDF will be saved. You can generate a branded copy from the candidate card.')
        :tr('עותק קורות חיים ממותג יצורף לצד המקור.','A branded CV will be added alongside the original.')}</p>
      <button type="button" className="gradientButton" disabled={busy} onClick={()=>void copy()}>{tr('אישור ייבוא למאגר הפרטי','Approve import into the private pool')}</button>
    </div>}
    {receipt&&<p role="status">{receipt.replayed
      ?tr('החבילה כבר יובאה. לא נוצרו רשומות או קבצים נוספים.','This package was already imported. No extra records or files were created.')
      :tr(`הייבוא הושלם. נשמרו ${receipt.events} רשומות היסטוריה ו־${receipt.documents} מסמכים.`,`Import complete. Saved ${receipt.events} history records and ${receipt.documents} documents.`)}</p>}
  </section>;
}
