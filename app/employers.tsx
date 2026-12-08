'use client';

import type {Job} from './models';
import UiIcon from './ui-icon';
import {PublicCandidateSearch} from './public-candidate-search';
import {PublicTestimonials, PublicIntroVideo} from './approved-content';

const services = [
  {icon:'jobs', he:['פרסום וקליטת הגשות','פתחו משרה, קבלו הגשות ובדקו מאיזה מקור הגיעה כל מועמדות.'],
    en:['Post jobs and receive applications','Post a job, receive applications and see where each one came from.']},
  {icon:'person', he:['קריאת קורות חיים','עיינו ברצף התפקידים, בתחומי האחריות ובהשכלה לפני שמתקדמים.'],
    en:['Read full resumes','Review career history, responsibilities and education before moving forward.']},
  {icon:'pipeline', he:['ניהול הגיוס בצוות','חלקו משימות, תאמו ראיונות ושמרו משוב והחלטות בכרטיס המועמד.'],
    en:['Manage hiring as a team','Assign tasks, schedule interviews and keep feedback and decisions on each candidate’s record.']},
];

export default function Employers({lang, onStart, onPost = onStart, organizationSearch = false, residenceOrganization}: {
  lang: 'he' | 'en'; jobs: Job[]; onStart: () => void; onPost?: () => void; organizationSearch?: boolean; residenceOrganization?: string;
}) {
  const he = lang === 'he';
  return <section className="employerLanding">
    <div className="employerHero employerSearchHero">
      <div className="employerSearchIntro">
        <h1>{he ? 'מגייסים אנשים טובים.' : 'Hire great people.'}<br/><em>{he ? 'מנהלים גיוס חכם.' : 'Run a smarter hiring process.'}</em></h1>
        <p>{he ? 'קראו קורות חיים אנונימיים מלאים, פרסמו משרה ונהלו הגשות וראיונות במקום אחד.' :
          'Read full anonymous resumes, post a job and manage applications and interviews in one place.'}</p>
        <PublicCandidateSearch key={residenceOrganization ?? String(organizationSearch)} lang={lang} organizationSearch={organizationSearch} residenceSearch={residenceOrganization === '9ebb58cd-1ebb-41bd-9b6f-07883551cac9'}/>
        <div className="employerSearchLinks">
          <button type="button" className="outlineButton employerPostButton" onClick={onPost}>
            {he ? 'פרסום משרה' : 'Post a job'}<UiIcon name="arrow-forward" size={17}/>
          </button>
          <a className="employerPlansLink" href="/employers/pricing">{he ? 'תוכניות והתנסות' : 'Plans and trial'}</a>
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
