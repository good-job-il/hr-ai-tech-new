'use client';

import {useState, type FormEvent} from 'react';
import {db} from '../lib/supabase';
import {workspaceViewAllowed} from '../lib/workspace-navigation.mjs';
import {roleLabel} from '../lib/workspace-permissions';

const views = [
  ['org-work', 'העבודה שלי', 'My work'],
  ['org-candidates', 'מועמדים', 'Candidates'],
  ['org-jobs', 'משרות ותהליכים', 'Jobs and pipelines'],
  ['org-interviews', 'ראיונות', 'Interviews'],
  ['notifications', 'התראות', 'Notifications'],
  ['org-clients', 'לקוחות', 'Clients'],
  ['org-team', 'צוות והרשאות', 'Team and permissions'],
  ['org-reports', 'דוחות', 'Reports'],
  ['org-partnerships', 'שיתופי פעולה', 'Partnerships'],
  ['org-rewards', 'תגמולים', 'Rewards'],
  ['org-billing', 'מנוי וחבילות', 'Subscription and packages'],
  ['org-company', 'פרופיל חברה', 'Company profile'],
  ['org-connections', 'חיבורים', 'Connections'],
] as const;

type Result = { role: string; status: string; capabilities: string[] };
type Member = { user_id: string; display_name: string };

export default function PlatformSupportMemberDiagnostics({sessionId, members, organization, lang}: {
  sessionId: string;
  members: Member[];
  organization: {id: string; kind: string};
  lang: 'he' | 'en';
}) {
  const he = lang === 'he';
  const t = (hebrew: string, english: string) => he ? hebrew : english;
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function inspect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!db || busy) return;
    const fields = new FormData(event.currentTarget);
    setResult(null);
    setError('');
    setBusy(true);
    try {
      const response = await db.rpc('platform_support_member_diagnostics', {
        sid: sessionId, member: fields.get('member'), reason: String(fields.get('reason') ?? '').trim(),
      });
      if (response.error) throw response.error;
      setResult(response.data as Result);
    } catch {
      setError('unavailable');
    } finally {
      setBusy(false);
    }
  }

  if (!members.length) return null;

  return <section className="detailPanel">
    <h2>{t('בדיקת גישה של חבר צוות', 'Check a team member’s access')}</h2>
    <p>{t('הבדיקה מציגה את הרשאות המשתמש בארגון ואת התפריטים הזמינים לפי הרשאותיו. הבדיקה מתועדת על שמך.', 'Review organization permissions and menu availability. The diagnosis is recorded under your name.')}</p>
    <form onSubmit={inspect} onChange={() => {setResult(null); setError('');}}>
      <label>{t('חבר צוות', 'Team member')}
        <select name="member" defaultValue="" required disabled={busy}>
          <option value="" disabled>{t('בחר חבר צוות', 'Select a team member')}</option>
          {members.map(member => <option value={member.user_id} key={member.user_id}>{member.display_name}</option>)}
        </select>
      </label>
      <label>{t('סיבת הבדיקה או מספר פניית התמיכה', 'Reason or support ticket reference')}
        <input name="reason" required maxLength={500} disabled={busy}/>
      </label>
      <button type="submit" disabled={busy}>{t('בדיקת הרשאות', 'Check access')}</button>
    </form>
    {error && <p role="alert">{t('בדיקת ההרשאות נכשלה. ודאו שסיבת התמיכה הוזנה ושהסשן עדיין פעיל.', 'We could not check permissions. Enter a reason and make sure the support session is still active.')}</p>}
    {result && <div role="status">
      <h3>{roleLabel(result.role, he)}</h3>
      {result.status === 'active' ? <ul>
        {views.filter(([view]) => workspaceViewAllowed(view, {
          org: organization, role: result.role, capabilities: result.capabilities, signedIn: true, ready: true,
        })).map(([view, hebrew, english]) => <li key={view}>{t(hebrew, english)}</li>)}
      </ul> : <p>{t('חברות המשתמש בארגון אינה פעילה.', 'This user’s organization membership is inactive.')}</p>}
    </div>}
  </section>;
}
