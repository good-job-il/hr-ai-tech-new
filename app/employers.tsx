'use client';

import {useState} from 'react';
import type {Job} from './models';
import UiIcon from './ui-icon';
import type {SavedSearchOwner} from './candidate-saved-filters';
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

export default function Employers({lang, jobs, onStart, onPost = onStart, organizationSearch = false, residenceOrganization, onSearchJob, onCandidateTools, searchOnly = false, savedSearchOwner}: {
  lang: 'he' | 'en'; jobs: Job[]; onStart: () => void; onPost?: () => void; organizationSearch?: boolean; residenceOrganization?: string;
  onSearchJob?: (job: Job) => void;
  onCandidateTools?: (section: 'pool' | 'saved') => void;
  searchOnly?: boolean;
  savedSearchOwner?: SavedSearchOwner;
}) {
  const he = lang === 'he';
  const [selectedJob, setSelectedJob] = useState('');
  const job = jobs.find(item => item.id === selectedJob);
  const money = new Intl.NumberFormat(he ? 'he-IL' : 'en-IL', {style:'currency',currency:'ILS',maximumFractionDigits:0});
  const salary = job?.salary_max ? (
    job.salary_min ? `${money.format(job.salary_min)}–${money.format(job.salary_max)}`
      : (he ? 'עד ' : 'Up to ') + money.format(job.salary_max)
  ) : '';
  const jobSearch = onSearchJob && jobs.length > 0 ? <form className="employerSearchJob" onSubmit={event => {
    event.preventDefault();
    if (job) onSearchJob(job);
  }}>
    <div>
      <strong>{he ? 'חיפוש מועמדים למשרה' : 'Find candidates for a job'}</strong>
      <p>{he ? 'בחרו משרה והמערכת תמלא עבורכם את מסנני החיפוש לפי פרטיה.' :
        'Choose a job to fill in the search filters from its details.'}</p>
      {job && <p>{[
        job.location, salary, job.experience_years == null ? '' : (
          he ? `${job.experience_years} שנות ניסיון ומעלה` : `${job.experience_years}+ years of experience`
        ),
      ].filter(Boolean).join(' · ')}</p>}
    </div>
    <label className="publicCandidateField">
      {he ? 'המשרות שלי' : 'My jobs'}
      <select value={selectedJob} onChange={event => setSelectedJob(event.target.value)}>
        <option value="">{he ? 'בחירת משרה' : 'Choose a job'}</option>
        {jobs.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select>
    </label>
    <button type="submit" className="outlineButton" disabled={!job}>{he ? 'חיפוש לפי המשרה' : 'Search for this job'}</button>
  </form> : undefined;
  const search = <PublicCandidateSearch key={residenceOrganization ?? String(organizationSearch)}
    lang={lang} organizationSearch={organizationSearch} residenceSearch={residenceOrganization === '9ebb58cd-1ebb-41bd-9b6f-07883551cac9'}
    afterFilters={jobSearch} onCandidateTools={onCandidateTools} standalone savedSearchOwner={savedSearchOwner}/>;
  if (searchOnly) return <div className="employerSearchPage">{search}</div>;
  return <section className="employerLanding">
    <div className="employerHero employerSearchHero">
      <div className="employerSearchIntro">
        <h1>{he ? 'מגייסים אנשים טובים.' : 'Hire great people.'}<br/><em>{he ? 'מנהלים גיוס חכם.' : 'Run a smarter hiring process.'}</em></h1>
        <p>{he ? 'קראו קורות חיים אנונימיים מלאים, פרסמו משרה ונהלו הגשות וראיונות במקום אחד.' :
          'Read full anonymous resumes, post a job and manage applications and interviews in one place.'}</p>
        <div className="employerSearchLinks">
          <a className="outlineButton employerCandidateSearchButton" href="/?view=employer-search">{he?'חיפוש מועמדים':'Candidate search'}</a>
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
        <p>{he ? 'כולל משרה אחת לפרסום ולעריכה. לאחר הכניסה לסביבת הגיוס, צוות הפיילוט מתאם את הפעלת הניסיון.' :
          'Includes one job to post and edit. After you enter the hiring workspace, the pilot team coordinates trial activation.'}</p></div>
      <button className="gradientButton" type="button" onClick={onStart}>{he ? 'פתיחת סביבת גיוס' : 'Open a hiring workspace'}</button>
    </section>
    <PublicIntroVideo lang={lang}/><PublicTestimonials lang={lang}/>
  </section>;
}
