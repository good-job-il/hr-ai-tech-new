'use client';

import {useEffect,useState} from 'react';
import {db} from '../lib/supabase';

const fields = [
  ['full_name','שם מלא','Full name'],['email','דוא״ל','Email'],
  ['desired_work_field','תחום עבודה מבוקש','Desired work field'],
  ['desired_work_region','אזור עבודה מבוקש','Desired work region'],['cv','קורות חיים','CV'],
] as const;
const baseUrl = 'https://www.hr-ai.tech/api/integrations/website';
const api = `${baseUrl}/candidates`;
const webhook = `${baseUrl}/webhook`;
type Mapping = Record<string,string>;
const defaultMapping: Mapping = Object.fromEntries(fields.map(([key])=>[key,key]));
type Receipt = 'received'|'test_passed'|'invalid_submission'|'unavailable';
type Settings = {domain:string;active:boolean;mapping:Mapping;last_receipt:Receipt|null;last_receipt_at:string|null;last_receipt_has_cv:boolean|null;last_receipt_endpoint:'api'|'webhook'|null};
const hex = (bytes: Uint8Array) => [...bytes].map(value=>value.toString(16).padStart(2,'0')).join('');

export default function ExternalWebsiteIntake({org,lang}:{org:string;lang:'he'|'en'}) {
  const t = (he:string,en:string) => lang==='he'?he:en;
  const [settings,setSettings] = useState<Settings|null>(null);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState(false);
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState('');
  const [key,setKey] = useState('');

  useEffect(()=>{
    let mounted=true;
    void db!.rpc('external_website_intake_settings',{org}).then(({data,error})=>{
      if(!mounted) return;
      setSettings(error?null:data);
      setError(!!error);
      setLoading(false);
    });
    return ()=>{mounted=false;};
  },[org]);

  async function refresh() {
    const result = await db!.rpc('external_website_intake_settings',{org});
    setError(!!result.error);
    if (!result.error) setSettings(result.data);
    return !result.error;
  }

  async function save(form: HTMLFormElement, rotate:boolean) {
    const data = new FormData(form);
    const domain = String(data.get('domain')).trim().toLowerCase();
    const mapping = Object.fromEntries(fields.map(([field])=>[field,String(data.get(field)??'').trim()]).filter(([,path])=>path));
    setBusy(true);setNotice('');
    try {
      const fresh = rotate ? crypto.getRandomValues(new Uint8Array(32)) : null;
      const token = fresh ? hex(fresh) : '';
      const newDigest = token ? hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)))) : null;
      const {error} = await db!.rpc('save_external_website_intake',{org,domain,mapping,new_digest:newDigest});
      if (error) throw error;
      if (token) setKey(token);
      await refresh();
      setNotice(token ? t('המפתח נוצר. העתיקו אותו להגדרות השרת או ספק הטפסים.','Key created. Copy it to your server or form provider settings.')
        : t('המיפוי נשמר.','Mapping saved.'));
    } catch {
      setNotice(t('השמירה נכשלה. בדקו את הדומיין ואת שמות השדות.','Unable to save. Check the domain and field names.'));
    } finally { setBusy(false); }
  }

  async function disconnect() {
    setBusy(true);setNotice('');
    const {error} = await db!.rpc('disconnect_external_website_intake',{org});
    if (!error) { setKey(''); await refresh(); }
    setNotice(error?t('לא ניתן לנתק את החיבור.','Unable to disconnect.')
      :t('החיבור נותק. פניות שכבר נקלטו נשארו במאגר.','Disconnected. Previously received inquiries were kept.'));
    setBusy(false);
  }

  async function copy(value:string) {
    try { await navigator.clipboard.writeText(value); setNotice(t('הועתק.','Copied.')); }
    catch { setNotice(t('ההעתקה נכשלה. אפשר להעתיק ידנית.','Unable to copy. You can copy it manually.')); }
  }

  const receipt = settings?.last_receipt;
  const receiptLabel = receipt==='received'?t('פנייה התקבלה','Submission received')
    :receipt==='test_passed'?t('בדיקת המיפוי עברה ללא יצירת כרטיס','Mapping test passed without creating a candidate')
    :receipt==='invalid_submission'?t('הפנייה האחרונה נדחתה. בדקו את השדות וסוג הקובץ.','The last submission was rejected. Check its fields and attachment format.')
    :receipt==='unavailable'?t('השמירה האחרונה נכשלה. נסו לשלוח שוב.','The last save failed. Try sending again.')
    :t('טרם התקבלה פנייה מהחיבור הזה.','No submission has arrived through this connection.');

  return <section className="detailPanel">
    <h2>{t('חיבור טופס קיים','Connect an existing form')}</h2>
    <p>{t('חברו טופס מהאתר או מספק הטפסים למאגר הפרטי של הארגון.','Connect a form from your site or form provider to your private candidate pool.')}</p>
    {loading ? <p role="status">{t('טוען…','Loading…')}</p> : error ? <p role="alert">{t('לא ניתן לטעון את החיבור.','Unable to load the connection.')}</p> : <>
      <h3>{t('כתובות לשליחה','Submission endpoints')}</h3>
      <dl>
        <dt>{t('API · שדות קבועים','API · Standard fields')}</dt><dd><code dir="ltr">{api}</code> <button type="button" aria-label={t('העתקת כתובת API','Copy API URL')} onClick={()=>void copy(api)}>{t('העתקה','Copy')}</button></dd>
        <dt>{t('Webhook · מיפוי לפי הטופס','Webhook · Your mapped fields')}</dt><dd><code dir="ltr">{webhook}</code> <button type="button" aria-label={t('העתקת כתובת Webhook','Copy webhook URL')} onClick={()=>void copy(webhook)}>{t('העתקה','Copy')}</button></dd>
      </dl>
      <p>{t('הגדירו שליחת POST עם המפתח בכותרת Authorization מסוג Bearer. שמרו את המפתח בשרת או אצל ספק הטפסים.','Send a POST with a Bearer Authorization header. Keep the key on your server or with your form provider.')}</p>
      <p>{settings ? (settings.active?t('חיבור פעיל','Connected'):t('נדרשת הפעלה מחדש','Reconnection required')) : t('טרם הוגדר חיבור','No connection configured')}</p>
      <form onSubmit={e=>{e.preventDefault();const button=(e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null;void save(e.currentTarget,!settings||button?.value==='rotate');}}>
        <label>{t('דומיין האתר','Website domain')}<input name="domain" dir="ltr" required maxLength={253} defaultValue={settings?.domain} placeholder="example.org"/></label>
        <fieldset>
          <legend>{t('מיפוי שדות ל־Webhook','Webhook field mapping')}</legend>
          <p>{t('הזינו את שמות השדות שהטופס שולח. בשדה מקונן השתמשו בנקודה, למשל applicant.email.','Enter the field names your form sends. For nested values use a dot, such as applicant.email.')}</p>
          {fields.map(([field,he,en])=><label key={field}>{t(he,en)}{field==='cv'&&t(' (אופציונלי)',' (optional)')}
            <input name={field} dir="ltr" required={field!=='cv'} maxLength={120} defaultValue={settings?settings.mapping[field]??'':defaultMapping[field]}/>
          </label>)}
        </fieldset>
        <button className="gradientButton" disabled={busy}>{settings?t('שמירת מיפוי','Save mapping'):t('יצירת מפתח חיבור','Create connection key')}</button>
        {settings && <button type="submit" value="rotate" disabled={busy} onClick={e=>{if (!window.confirm(t('החלפת המפתח תבטל את המפתח הקודם. להמשיך?','Replacing the key disables the previous key. Continue?'))) e.preventDefault();}}>{t('החלפת מפתח','Replace key')}</button>}
      </form>
      {key && <div className="detailPanel">
        <label>{t('מפתח חיבור · מוצג פעם אחת','Connection key · shown once')}<input dir="ltr" readOnly value={key} autoComplete="off" spellCheck={false}/></label>
        <button type="button" onClick={()=>void copy(key)}>{t('העתקת מפתח','Copy key')}</button>
        <button type="button" onClick={()=>setKey('')}>{t('הסתרת מפתח','Hide key')}</button>
      </div>}
      <h3>{t('בדיקת קליטה','Check delivery')}</h3>
      <p>{t('שלחו פנייה פיקטיבית מהטופס ובדקו את התוצאה כאן. לבדיקת מיפוי בלבד אפשר להוסיף את הכותרת','Send a fictitious submission from your form, then check the result here. For mapping validation only, add the header')} <code dir="ltr">X-HR-Intake-Test: 1</code>.</p>
      <p role="status">{receiptLabel}{settings?.last_receipt_at && <> · {new Date(settings.last_receipt_at).toLocaleString(lang)} · {settings.last_receipt_endpoint==='api'?'API':'Webhook'}{settings.last_receipt_has_cv&&t(' · כולל קובץ',' · attachment included')}</>}</p>
      <button type="button" disabled={busy||!settings} onClick={()=>void refresh()}>{t('בדיקת קליטה אחרונה','Check latest delivery')}</button>
      {settings && <button type="button" disabled={busy} onClick={()=>{if(window.confirm(t('לנתק את החיבור ולעצור קליטת פניות חדשות ממנו?','Disconnect this integration and stop new submissions?'))) void disconnect();}}>{t('ניתוק API ו־Webhook','Disconnect API and webhook')}</button>}
      <details><summary>{t('דוגמה לשליחה דרך API','API request example')}</summary>
        <pre dir="ltr">{`POST ${api}\nAuthorization: Bearer YOUR_SERVER_KEY\nContent-Type: application/json\nIdempotency-Key: your-form-event-id\n\n{"full_name":"Test candidate","email":"qa@example.invalid",\n "desired_work_field":"Operations","desired_work_region":"North"}`}</pre>
        <p>{t('קובץ אופציונלי נשלח כשדה cv בבקשת multipart, או כאובייקט JSON עם filename ו־base64. נתמכים PDF, DOCX ו־TXT עד 3MB. אם הספק שולח קישור לקובץ, שרת האתר צריך לצרף את תוכן הקובץ.','Attach an optional cv in multipart or as a JSON object with filename and base64. PDF, DOCX and TXT up to 3 MB are supported. If your provider sends a file link, your server must attach the file contents.')}</p>
      </details>
    </>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
