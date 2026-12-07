'use client';

import {useEffect, useState} from 'react';
import {db} from '../lib/supabase';

export default function TestApplicationDelete({id, lang, onDeleted, kind = 'application'}: {
  id: string;
  lang: 'he' | 'en';
  onDeleted: () => void;
  kind?: 'application' | 'job';
}) {
  const t = (he: string, en: string) => lang === 'he' ? he : en;
  const [allowed, setAllowed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    void db?.rpc(kind === 'job' ? 'can_delete_test_job' : 'can_delete_test_application', {[kind]: id}).then(result => {
      if (active) setAllowed(!result.error && result.data === true);
    });
    return () => { active = false; };
  }, [id, kind]);

  async function remove() {
    if (!db || busy || !allowed || !window.confirm(kind === 'job' ? t(
      'למחוק לצמיתות את משרת הבדיקה, הגשות הבדיקה שלה וקובצי קורות החיים שצורפו?',
      'Permanently delete this test job, its test applications, and their attached CVs?',
    ) : t(
      'למחוק לצמיתות את הגשת הבדיקה, קובץ קורות החיים המצורף והיסטוריית ההגשה?',
      'Permanently delete this test application, its attached CV, and its application history?',
    ))) return;
    setBusy(true);
    setError(false);
    try {
      const result = await db.rpc(kind === 'job' ? 'delete_test_job' : 'delete_test_application', {[kind]: id});
      if (result.error) throw result.error;
      setAllowed(false);
      onDeleted();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  if (!allowed) return null;
  return <div>
    <button type="button" disabled={busy} onClick={() => void remove()}>
      {busy ? t('מוחק…', 'Deleting…') : kind === 'job' ? t('מחיקת משרת בדיקה', 'Delete test job') : t('מחיקת הגשת בדיקה', 'Delete test application')}
    </button>
    {error && <p role="alert">{kind === 'job' ? t('מחיקת משרת הבדיקה נכשלה.', 'Could not delete the test job.') : t('מחיקת הגשת הבדיקה נכשלה.', 'Could not delete the test application.')}</p>}
  </div>;
}
