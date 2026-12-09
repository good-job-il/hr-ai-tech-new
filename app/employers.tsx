'use client';

import {useState} from 'react';
import type {Job} from './models';
import UiIcon from './ui-icon';
import type {SavedSearchOwner} from './candidate-saved-filters';
import {PublicCandidateSearch} from './public-candidate-search';
import {PublicTestimonials, PublicIntroVideo} from './approved-content';

const hiringPaths = [
  {id:'employer-internal', icon:'employers',
    he:['מגייסים לארגון שלנו','רכזו משרות והגשות, חלקו אחריות בין צוות הגיוס והמנהלים וקבלו החלטות יחד.','יתרונות לארגונים'],
    en:['Hiring for your organization','Manage jobs and applications together, share responsibility with hiring managers and make decisions as a team.','Benefits for employers']},
  {id:'employer-agency', icon:'team',
    he:['מגייסים עבור לקוחות','שייכו משרות ללקוחות, נהלו הפניות ותנו ללקוח מקום לראות מועמדים ולשלוח משוב.','יתרונות לחברות השמה'],
    en:['Recruiting for clients','Link jobs to clients, manage referrals and give clients a place to review candidates and leave feedback.','Benefits for staffing agencies']},
];

const benefits = [
  {id:'employer-internal', he:['משרות והגשות בארגון','פרסמו משרות, סננו הגשות לפי שלב ומקור ותנו למנהלים לעקוב אחרי הטיפול.'], en:['Jobs and applications','Post jobs, filter applications by stage and source, and let managers track progress.']},
  {he:['תיאום בין המגייסים למנהלים','רכזו משימות, ראיונות והחלטות עם אחראי ופעולת המשך לכל מועמדות.'], en:['Coordination with hiring managers','Keep tasks, interviews and decisions together, with an owner and a next step for each application.']},
  {he:['חיפוש מותאם למשרה','חפשו לפי ניסיון, תפקידים וכישורים במאגר הזמין לכם.'], en:['Search tailored to the job','Find candidates by experience, previous roles and skills in the pool you can access.']},
  {id:'employer-agency', he:['משרות לפי לקוח','ראו את המשרות, ההפניות והמשוב של כל לקוח.'], en:['Jobs by client','See jobs, candidate referrals and feedback for each client.']},
  {he:['פורטל לקוח','שתפו מועמדים נבחרים לפי הרשאה וקבלו משוב מהלקוח.'], en:['Client portal','Share selected candidates with authorized clients and receive their feedback.']},
  {he:['מאגר ארגוני פרטי','חפשו במאגר שלכם ונהלו גישה לפרטים לפי הרשאות הצוות.'], en:['Private candidate pool','Search your own pool and manage access to candidate details by team role.']},
  {he:['מעבר ממערכת קיימת','בדקו קובצי ייבוא בתצוגה מקדימה לפני שמצרפים רשומות, היסטוריה ומסמכים נתמכים.'], en:['Move from another system','Preview your import before bringing over records, history and supported documents.']},
  {he:['מעקב אחרי טיפול ומשוב','ראו אילו הגשות, תזכורות ומשובים עדיין דורשים טיפול.'], en:['Track follow-ups and feedback','See which applications, reminders and feedback still need attention.']},
  {he:['דוחות ותצוגות לצוות','התאימו עמודות, שמרו חיפושים והשוו מקורות ושלבי גיוס.'], en:['Team views and reports','Customize columns, save searches and compare sources and hiring stages.']},
  {he:['שיתוף משרות בקישור אחד','הפנו מועמדים מערוצי הפרסום שלכם לעמוד המשרה ב־HR AI.'], en:['One link to share a job','Send candidates from your posting channels to your job page on HR AI.']},
  {he:['תיעוד בכרטיס המועמד','רכזו שיחות, תוצאות סינון, הערות ומסמכים בכרטיס אחד.'], en:['Candidate history in one place','Keep calls, screening outcomes, notes and documents on the candidate record.']},
  {he:['שיתוף נפרד לכל לקוח','כל לקוח יכול לעיין במועמדים ששיתפתם איתו ולהחזיר משוב על ההפניה.'], en:['Separate access for each client','Each client can see the candidates you shared with them and give feedback on the referral.']},
];

const plans = [
  {he:['מנוי למערכת הגיוס','לניהול שוטף של עבודת הצוות והמאגר.'], en:['Hiring workspace subscription','Manage your team’s hiring and candidate pool day to day.']},
  {he:['פרסום משרות','משרה בודדת או חבילת פרסום לפי הצורך.'], en:['Job posting','Post a single job or choose a posting package.']},
  {he:['קרדיטים לקורות חיים','לפתיחת פרטים לאחר חיפוש, לפי הרשאה ותנאי התוכנית.'], en:['Resume credits','Open candidate details after a search, subject to permissions and your plan.']},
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
  return <section className="employerLanding employerCombinedLanding">
    <div className="employerLandingHero">
      <h1>{he ? 'מערכת אחת.' : 'One platform.'}<br/><em>{he ? 'דרך עבודה שמתאימה לכם.' : 'A way of working that fits your team.'}</em></h1>
      <p>{he ? 'מתחילים מחשבון גיוס אחד ובוחרים איך הצוות שלכם מגייס.' :
        'Start with one hiring account and choose how your team recruits.'}</p>
      <button className="gradientButton" type="button" onClick={onStart}>{he ? 'פתיחת סביבת גיוס' : 'Open a hiring workspace'}</button>
      <div className="employerHiringPaths">
        {hiringPaths.map(path => {
          const [title, description, action] = path[lang];
          return <section key={path.id}>
            <UiIcon name={path.icon} size={21}/>
            <h2>{title}</h2><p>{description}</p>
            <a className="outlineButton" href={`#${path.id}`}>{action}</a>
          </section>;
        })}
      </div>
    </div>
    <article className="employerResumeSample" aria-labelledby="employer-sample-title">
      <div className="employerSampleHeading">
        <h2 id="employer-sample-title">{he ? 'נהג/ת משאית' : 'Truck driver'}</h2>
        <span>{he ? 'קורות חיים אנונימיים לדוגמה' : 'Sample anonymous resume'}</span>
      </div>
      <p>{he ? 'אזור המרכז · הובלה והפצה · רכב כבד' : 'Central district · Transport and distribution · Heavy vehicles'}</p>
      <details>
        <summary>{he ? 'פירוט התפקיד האחרון' : 'Latest role details'}</summary>
        <p>{he ? 'נהיגה ברכב כבד, חלוקה והפצה ותיאום מול המחסן.' :
          'Drove heavy vehicles, handled deliveries and coordinated with the warehouse.'}</p>
      </details>
      <a className="outlineButton employerCandidateSearchButton" href="/?view=employer-search">
        {he ? 'לחיפוש מועמדים' : 'Search candidates'}<UiIcon name="arrow-forward" size={17}/>
      </a>
    </article>
    <section className="employerLandingSection">
      <h2>{he ? 'כלים לצוות בכל שלב' : 'Tools for every stage of hiring'}</h2>
      <div className="employerBenefitGrid">
        {benefits.map(benefit => {
          const [title, description] = benefit[lang];
          return <article key={benefit.en[0]} id={benefit.id}>
            <h3>{title}</h3><p>{description}</p>
          </article>;
        })}
      </div>
    </section>
    <section className="employerLandingSection">
      <h2>{he ? 'שלוש דרכים לעבוד עם HR AI' : 'Three ways to use HR AI'}</h2>
      <div className="employerPlanGrid">
        {plans.map(plan => {
          const [title, description] = plan[lang];
          return <article key={plan.en[0]}><h3>{title}</h3><p>{description}</p></article>;
        })}
      </div>
      <div className="employerLandingActions">
        <a className="outlineButton" href="/employers/pricing">{he ? 'למחירים ותוכניות' : 'Plans and pricing'}</a>
        <button type="button" className="outlineButton" onClick={onPost}>{he ? 'פרסום משרה' : 'Post a job'}</button>
      </div>
    </section>
    <section className="employerTrial">
      <div><h2>{he ? 'התחילו עם משרה אחת ו־30 ימי ניסיון' : 'Start with one job and a 30-day trial'}</h2>
        <p>{he ? 'צוות הפיילוט מתאם את ההפעלה. אפשר לפרסם ולערוך את המשרה במהלך ההתנסות.' :
          'The pilot team coordinates activation. You can post and edit your job during the trial.'}</p></div>
      <button className="gradientButton" type="button" onClick={onStart}>{he ? 'פתיחת סביבת גיוס' : 'Open a hiring workspace'}</button>
    </section>
    <PublicIntroVideo lang={lang}/><PublicTestimonials lang={lang}/>
  </section>;
}
