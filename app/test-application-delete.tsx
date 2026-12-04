'use client';

import {useEffect, useState} from 'react';
import {db} from '../lib/supabase';

export default function TestApplicationDelete({id, lang, onDeleted}: {
  id: string;
  lang: 'he' | 'en';
  onDeleted: () => void;
}) {
  const t = (he: string, en: string) => lang === 'he' ? he : en;
  const [allowed, setAllowed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    void db?.rpc('can_delete_test_application', {application: id}).then(result => {
      if (active) setAllowed(!result.error && result.data === true);
    });
    return () => { active = false; };
  }, [id]);

  async function remove() {
    if (!db || busy || !allowed || !window.confirm(t(
      'למחוק לצמיתות את הגשת הטסט, קובץ קורות החיים המצורף והיסטוריית ההגשה?',
      'Permanently delete this test application, its attached CV, and its application history?',
    ))) return;
    setBusy(true);
    setError(false);
    try {
      const result = await db.rpc('delete_test_application', {application: id});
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
      {busy ? t('מוחק…', 'Deleting…') : t('מחיקת הגשת טסט', 'Delete test application')}
    </button>
    {error && <p role="alert">{t('מחיקת הגשת הטסט נכשלה.', 'Could not delete the test application.')}</p>}
  </div>;
}
