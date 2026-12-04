'use client';

import {useEffect,useState} from 'react';
import {db} from '../lib/supabase';

const consentVersion='2026-12-04';

export default function CandidateSearchConsent({lang}:{lang:'he'|'en'}) {
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const [enabled,setEnabled]=useState<boolean|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);

  useEffect(()=>{
    let current=true;
    void db!.rpc('my_candidate_search_consent').then(result=>{
      if(!current)return;
      if(result.error){setError(true);return;}
      setEnabled(result.data===true);
    });
    return ()=>{current=false;};
  },[]);

  async function accept() {
    setBusy(true);
    setError(false);
    try {
      const result=await db!.rpc('accept_my_candidate_search_consent',{version:consentVersion});
      if(result.error||result.data!==true){setError(true);return;}
      setEnabled(true);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return <section className="accountPreference" aria-labelledby="candidate-search-consent">
    <div>
      <h2 id="candidate-search-consent">{t('אישור להופיע בחיפוש מועמדים','Consent to appear in candidate search')}</h2>
      <p>{t('אפשר לאפשר לחברות השמה ולארגונים שכבר מורשים לעיין ברשומות הקיימות המקושרות למייל המאומת שלך למצוא אותן לפי שם, חברה, ניסיון ופרטים מקצועיים נוספים. האישור אופציונלי, נשמר בחשבון וניתן פעם אחת. לפניות בנושא פרטיות אפשר להשתמש בכפתור העזרה. הגשה ישירה למשרה אינה תלויה באישור הזה.','Allow agencies and employers that already have access to existing records linked to your verified email to find them by name, employer, experience and other professional details. Consent is optional and is recorded in your account as a one-time action. For privacy requests, use Help. Direct job applications are available without this consent.')}</p>
      {enabled===false&&<button type="button" disabled={busy} onClick={()=>void accept()}>{t('אני מסכים להופיע בחיפוש','I agree to appear in search')}</button>}
      {enabled&&<p role="status">{t('ההסכמה לחיפוש נשמרה.','Your consent to appear in search is recorded.')}</p>}
      {error&&<p role="alert">{t('לא ניתן לטעון או לעדכן את ההסכמה. יש לוודא שהמייל מאומת ולנסות שוב.','Consent could not be loaded or updated. Verify your email and try again.')}</p>}
    </div>
  </section>;
}
