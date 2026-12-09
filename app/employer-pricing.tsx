import {useRef} from 'react';
import BrandIcon from './brand-icon';
import BrandWordmark from './brand-wordmark';
import UiIcon from './ui-icon';
import styles from './employer-pricing.module.css';

const boardStages = [
  {
    title: ['הגשות חדשות', 'New applications'],
    candidates: [
      {name: ['נועה לוי', 'Noa Levi'], detail: ['ניתוח נתונים', 'Data analytics']},
      {name: ['עידן כהן', 'Idan Cohen'], detail: ['אנליזה עסקית', 'Business analytics']},
    ],
  },
  {
    title: ['ראיון', 'Interview'],
    candidates: [{name: ['מאיה ברק', 'Maya Barak'], detail: ['ראיון מקצועי', 'Technical interview']}],
  },
  {
    title: ['הצעה', 'Offer'],
    candidates: [{name: ['דניאל רז', 'Daniel Raz'], detail: ['הצעה נשלחה', 'Offer sent']}],
  },
] as const;

export default function EmployerPricing({lang, onStart}: {lang: 'he' | 'en'; onStart: () => void}) {
  const he = lang === 'he';
  const tr = (hebrew: string, english: string) => he ? hebrew : english;
  const locale = he ? 0 : 1;
  const demoDialog = useRef<HTMLDialogElement>(null);
  const demoVideo = useRef<HTMLVideoElement>(null);

  return (
    <section className={styles.page} dir={he ? 'rtl' : 'ltr'} aria-labelledby="employer-pricing-title">
      <div className={styles.hero}>
        <div className={styles.copy}>
          <nav className={styles.breadcrumb} aria-label={tr('מיקום בעמוד', 'Breadcrumb')}>
            <a href="/?view=employers">{tr('למעסיקים', 'For employers')}</a>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{tr('מחירים ותוכניות', 'Pricing and plans')}</span>
          </nav>
          <h1 id="employer-pricing-title">
            {tr('כל הגיוס שלך', 'All your hiring,')}<br/>
            <em>{tr('במקום אחד.', 'in one place.')}</em>
          </h1>
          <p>{tr('נהלו משרות, סננו הגשות ועקבו אחר מועמדים עד לשלב ההצעה.', 'Manage jobs, review applications and track candidates through to the offer stage.')}</p>
          <div className={styles.actions}>
            <button type="button" className="gradientButton" onClick={onStart}>
              {tr('בקשת ניסיון ל־30 יום', 'Request a free 30-day trial')}
              <UiIcon name="arrow-forward" size={17}/>
            </button>
            <button type="button" className={styles.demoButton} aria-haspopup="dialog" onClick={() => demoDialog.current?.showModal()}>
              <UiIcon name="camera" size={18}/>
              {tr('לצפייה בהדגמה', 'View the demo')}
            </button>
          </div>
          <p className={styles.trialNote}>{tr('אין חיוב אוטומטי בתום הניסיון.', 'There is no automatic charge when the trial ends.')}</p>
          <ul className={styles.inclusions}>
            <li>{tr('משרה אחת לפרסום ולעריכה לאורך הניסיון', 'One job to publish and edit throughout the trial')}</li>
            <li>{tr('עד 10 מועמדים מומלצים, בכפוף לזמינות ולהסכמתם', 'Up to 10 recommended candidates, subject to availability and consent')}</li>
          </ul>
          <p className={styles.activation}>{tr('הכפתור פותח את מסלול הכניסה לסביבת הגיוס. צוות הפיילוט מתאם את הפעלת 30 ימי הניסיון.', 'The button opens the hiring workspace sign-in flow. The pilot team coordinates activation of the 30-day trial.')}</p>
        </div>
        <figure id="recruiting-preview" className={styles.board} tabIndex={-1}>
          <figcaption>
            <span className={styles.brand}><BrandIcon/><BrandWordmark/></span>
            <span>{tr('תצוגה לדוגמה', 'Demo data')}</span>
          </figcaption>
          <div className={styles.boardRole}>
            <small>{tr('ניהול גיוס', 'Recruitment workspace')}</small>
            <strong>{tr('מנתח/ת נתונים', 'Data Analyst')}</strong>
            <span>{tr('תל אביב', 'Tel Aviv')}</span>
          </div>
          <div className={styles.pipeline}>
            {boardStages.map(stage => (
              <div key={stage.title[1]} className={styles.stage}>
                <h2>{stage.title[locale]}</h2>
                {stage.candidates.map(candidate => (
                  <div key={candidate.name[1]} className={styles.candidate}>
                    <strong>{candidate.name[locale]}</strong>
                    <span>{candidate.detail[locale]}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </figure>
      </div>
      <div className={styles.services}>
        <article className={styles.service}>
          <UiIcon name="jobs" size={23}/>
          <h2>{tr('פרסום משרות', 'Job posting')}</h2>
          <strong>{tr('משרה בודדת או חבילה', 'A single posting or a job pack')}</strong>
          <p>{tr('צפייה בהגשות ישירות כלולה בפרסום לפי תנאי התוכנית.', 'Under the plan, viewing direct applications is included with the posting.')}</p>
          <details>
            <summary>{tr('לפרטי פרסום משרה', 'Job posting details')}</summary>
            <p>{tr('הגישה לקורות החיים ולפרטים שהמועמד שיתף כלולה כל עוד המשרה פעילה ועוד 60 יום מסגירתה.', 'Access to the CV and details shared by the applicant is included while the job is active and for 60 days after it closes.')}</p>
          </details>
        </article>
        <article className={styles.service}>
          <UiIcon name="search" size={23}/>
          <h2>{tr('חיפוש מועמדים', 'Candidate search')}</h2>
          <strong>{tr('קרדיטים לפתיחת פרטים', 'Credits to unlock contact details')}</strong>
          <p>{tr('מתחילים מתקציר מקצועי אנונימי. אפשר לפתוח פרטי קשר בהרשאת המועמד.', 'Start with an anonymous professional summary. Contact details can be unlocked with the candidate’s permission.')}</p>
          <details>
            <summary>{tr('לפרטי החיפוש במאגר', 'Candidate search details')}</summary>
            <p>{tr('קרדיט נדרש לפתיחת פרטים של מועמד שנמצא במאגר ולא הגיש ישירות למשרה. עלות הפתיחה תוצג לפני אישור.', 'Credits apply to candidates found in the database who did not apply directly to the job. The cost will be shown before confirmation.')}</p>
          </details>
        </article>
      </div>
      <p className={styles.priceNote}>{tr('מחירי הפרסום והקרדיטים יפורסמו לאחר אישורם.', 'Posting and credit prices will be listed once finalized.')}</p>
      <dialog ref={demoDialog} className={styles.demoDialog} aria-labelledby="employer-demo-title" onClose={() => demoVideo.current?.pause()}>
        <div className={styles.demoHeader}>
          <h2 id="employer-demo-title">{tr('הדגמה של מערכת הגיוס', 'Recruitment system demo')}</h2>
          <form method="dialog">
            <button type="submit" aria-label={tr('סגירת ההדגמה', 'Close demo')}>×</button>
          </form>
        </div>
        <video ref={demoVideo} controls playsInline preload="none" poster="/media/employer-demo-poster.webp" className={styles.video}>
          <source src="/media/employer-demo-he.mp4" type="video/mp4"/>
          <track kind="captions" srcLang="he" label="עברית" src="/media/employer-demo-he.vtt" default={he}/>
          <track kind="subtitles" srcLang="en" label="English" src="/media/employer-demo-en.vtt" default={!he}/>
        </video>
        <p className={styles.demoNote}>{tr('קריינות בעברית. כתוביות בעברית ובאנגלית.', 'Hebrew narration with Hebrew and English captions.')}</p>
      </dialog>
    </section>
  );
}
