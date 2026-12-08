'use client';

import type {Job} from './models';
import type {AnonymousResume} from '../lib/anonymous-resume';
import UiIcon from './ui-icon';
import {PublicCandidateSearch} from './public-candidate-search';
import {AnonymousResumeDialog, ResumeContents} from './anonymous-resume';
import {PublicTestimonials, PublicIntroVideo} from './approved-content';

const demoResumes: Record<'he' | 'en', AnonymousResume> = {
  he: {
    metadata: {role_code:'operations-manager', region_code:'center', experience_band:'seven-plus'},
    document: {
      profile: 'מנהלת תפעול עם ניסיון בהובלת צוותי מחסן והפצה, תכנון עומסים ובקרת מלאי.',
      experience: 'מנהלת תפעול והפצה · 4 שנים\nניהול משמרות במחסן ובהפצה לסניפים. בניית דוחות Excel והטמעת תהליך לטיפול בהזמנות שעוכבו.\n\nראש צוות תפעול · 3 שנים\nניהול קליטת סחורה וספירות מלאי. תיאום אספקות מול נהגים וספקים.\n\nרכזת לוגיסטיקה · שנתיים\nמעקב אחר הזמנות והפקת דוחות שבועיים.',
      education: 'תואר ראשון במנהל עסקים והכשרה בניהול מלאי ושרשרת אספקה.',
      skills: 'ניהול צוות, בקרת מלאי, Excel ו־Priority.',
      languages: 'עברית שפת אם, אנגלית מקצועית.',
    },
  },
  en: {
    metadata: {role_code:'operations-manager', region_code:'center', experience_band:'seven-plus'},
    document: {
      profile: 'Operations manager experienced in leading warehouse and distribution teams, planning capacity and managing inventory.',
      experience: 'Operations and distribution manager · 4 years\nManaged warehouse and store distribution shifts. Built Excel reports and introduced a process for delayed orders.\n\nOperations team lead · 3 years\nManaged goods receiving and stock counts. Coordinated deliveries with drivers and suppliers.\n\nLogistics coordinator · 2 years\nTracked orders and produced weekly reports.',
      education: 'Bachelor’s degree in business administration and training in inventory and supply chain management.',
      skills: 'Team management, inventory control, Excel and Priority.',
      languages: 'Native Hebrew and professional English.',
    },
  },
};

const services = [
  {icon:'jobs', he:['פרסום וקליטת הגשות','פתחו משרה, קבלו הגשות ובדקו מאיזה מקור הגיעה כל מועמדות.'],
    en:['Post jobs and receive applications','Post a job, receive applications and see where each one came from.']},
  {icon:'person', he:['קריאת קורות חיים','עיינו ברצף התפקידים, בתחומי האחריות ובהשכלה לפני שמתקדמים.'],
    en:['Read full resumes','Review career history, responsibilities and education before moving forward.']},
  {icon:'pipeline', he:['ניהול הגיוס בצוות','חלקו משימות, תאמו ראיונות ושמרו משוב והחלטות בכרטיס המועמד.'],
    en:['Manage hiring as a team','Assign tasks, schedule interviews and keep feedback and decisions on each candidate’s record.']},
];

export default function Employers({lang, onStart, onPost = onStart}: {
  lang: 'he' | 'en'; jobs: Job[]; onStart: () => void; onPost?: () => void;
}) {
  const he = lang === 'he';
  return <section className="employerLanding">
    <div className="employerHero employerSearchHero">
      <div className="employerSearchIntro">
        <h1>{he ? 'מגייסים אנשים טובים.' : 'Hire great people.'}<br/><em>{he ? 'מנהלים גיוס חכם.' : 'Run a smarter hiring process.'}</em></h1>
        <p>{he ? 'קראו קורות חיים אנונימיים מלאים, פרסמו משרה ונהלו הגשות וראיונות במקום אחד.' :
          'Read full anonymous resumes, post a job and manage applications and interviews in one place.'}</p>
        <PublicCandidateSearch lang={lang}/>
        <div className="employerSearchLinks">
          <button type="button" className="outlineButton employerPostButton" onClick={onPost}>
            {he ? 'פרסום משרה' : 'Post a job'}<UiIcon name="arrow-forward" size={17}/>
          </button>
          <a className="employerPlansLink" href="/employers/pricing">{he ? 'תוכניות והתנסות' : 'Plans and trial'}</a>
        </div>
      </div>
      <div className="employerResumeExample">
        <div className="employerExampleCaption"><span>{he ? 'תצוגת מועמד' : 'Candidate preview'}</span><span>{he ? 'נתוני הדגמה' : 'Sample data'}</span></div>
        <div className="employerResumeCard">
          <span className="employerResumeIcon"><UiIcon name="jobs" size={23}/></span>
          <div>
            <small>{he ? 'קורות חיים אנונימיים' : 'Anonymous resume'}</small>
            <h2>{he ? 'מנהלת תפעול ולוגיסטיקה' : 'Operations and logistics manager'}</h2>
          </div>
          <p>{he ? 'אזור המרכז · 7 שנות ניסיון ומעלה' : 'Central region · 7+ years of experience'}</p>
          <div className="employerResumeRecent"><small>{he ? 'תפקיד אחרון' : 'Most recent role'}</small>
            <strong>{he ? 'ניהול תפעול והפצה ברשת קמעונאית' : 'Operations and distribution at a retail chain'}</strong>
          </div>
          <div className="publicCvChips">
            <span>{he ? 'ניהול צוות' : 'Team management'}</span>
            <span>{he ? 'בקרת מלאי' : 'Inventory control'}</span><span>Excel</span>
          </div>
          <AnonymousResumeDialog lang={lang} label={he ? 'לקורות החיים המלאים לדוגמה' : 'View full sample resume'} className="outlineButton employerOpenSample">
            <small>{he ? 'נתוני הדגמה' : 'Sample data'}</small>
            <ResumeContents value={demoResumes[lang]} lang={lang}/>
          </AnonymousResumeDialog>
        </div>
      </div>
    </div>
    <div className="employerServices">
      {services.map(service => <section key={service.icon}>
        <UiIcon name={service.icon} size={21}/>
        <h2>{service[lang][0]}</h2><p>{service[lang][1]}</p>
      </section>)}
    </div>
    <section className="employerTrial">
      <div><h2>{he ? '30 ימי ניסיון במערכת הגיוס' : 'Try the hiring workspace for 30 days'}</h2>
        <p>{he ? 'כולל משרה אחת לפרסום ולעריכה. הפעלת הניסיון בתיאום עם צוות הפיילוט.' :
          'Includes one job to post and edit. The pilot team coordinates trial activation.'}</p></div>
      <button className="gradientButton" type="button" onClick={onStart}>{he ? 'פתיחת סביבת גיוס' : 'Open a hiring workspace'}</button>
    </section>
    <PublicIntroVideo lang={lang}/><PublicTestimonials lang={lang}/>
  </section>;
}
