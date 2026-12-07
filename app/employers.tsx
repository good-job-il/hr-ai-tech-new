'use client';
import BrandIcon from './brand-icon';
import BrandWordmark from './brand-wordmark';
import UiIcon from './ui-icon';
import {PublicCandidateSearch} from './public-candidate-search';
import type {Job} from './models';import {PublicTestimonials,PublicIntroVideo} from './approved-content';
export default function Employers({lang, onStart}: {lang: 'he' | 'en'; jobs: Job[]; onStart: () => void}) {
  const he = lang === 'he';
  return <section className="employerLanding">
    <div className="employerHero employerSearchHero">
      <div className="employerSearchIntro">
        <span className="eyebrow">{he ? 'hr-ai.tech לארגונים' : 'hr-ai.tech for employers'}</span>
        <h1>{he ? 'מצאו מועמדים' : 'Find candidates'}<br/><em>{he ? 'לתפקיד הבא' : 'for your next hire'}</em></h1>
        <p>{he ? 'חפשו לפי תפקיד, כישורים וניסיון. אפשר לעיין בתוצאות אנונימיות גם בלי התחברות.' : 'Search by role, skills and experience. Browse anonymous results without signing in.'}</p>
        <PublicCandidateSearch lang={lang}/>
        <div className="employerSearchLinks">
          <button className="outlineButton" onClick={onStart}>
            {he ? 'פתיחת סביבת גיוס' : 'Open a recruitment workspace'}
          </button>
          <a className="outlineButton employerPricingLink" href="/employers/pricing">
            {he ? 'מחירים ותוכניות' : 'Pricing and plans'}
          </a>
        </div>
      </div>
      <div className="employerIllustration" aria-label={he ? 'איור תהליך הגיוס' : 'Hiring workflow illustration'}>
        <div className="illustrationBar"><BrandIcon/><BrandWordmark/></div>
        <div className="illustrationColumns">
          {[he ? 'חדש' : 'New', he ? 'ראיון' : 'Interview', he ? 'הצעה' : 'Offer'].map((stage, index) => <div key={stage}>
            <b>{stage}</b>{Array.from({length: 3 - index}, (_, card) => <div className="skeletonCard" key={card}><i/><i/></div>)}
          </div>)}
        </div>
        <small>{he ? 'איור ממשק — ללא נתוני מועמדים' : 'Interface illustration — no candidate data'}</small>
      </div>
    </div>
    <PublicIntroVideo lang={lang}/><h2>{he?'כל תהליך הגיוס, מהפרסום ועד הקבלה':'Your hiring process, from publishing to hiring'}</h2><div className="benefitGrid">{[['▣','פרסום משרות','Post jobs','תיאור התפקיד, דרישות ותנאי העסקה','Job descriptions, requirements and employment terms'],['♙','מאגר מועמדים','Candidate database','מאגר אישי ומשותף בחברת השמה, עם הרשאות','Personal and shared agency pools with permissions'],['⇄','תהליך גיוס','Hiring pipeline','מעקב שלבים ותיק מועמד מרוכז','Track hiring stages and review candidate profiles'],['▦','ראיונות ומשימות','Interviews and tasks','תכנון ראיונות וניהול משימות צוות','Schedule interviews and track team tasks'],['◇','הפרדת הרשאות','Role-based access','גישה לפי תפקיד ולפי ארגון','Access by role and organization']].map(([i,h,e,d,de])=><article className="benefit" key={h}><span className="featureIcon"><UiIcon name={h==='פרסום משרות'?'jobs':h==='מאגר מועמדים'?'team':h==='תהליך גיוס'?'pipeline':h==='ראיונות ומשימות'?'calendar':'admin'}/></span><h3>{he?h:e}</h3><p>{he?d:de}</p></article>)}</div><PublicTestimonials lang={lang}/><section className="joinBanner"><div><h2>{he?'מוכנים לפתוח את המשרה הבאה?':'Ready to post your next job?'}</h2><p>{he?'הקימו ארגון, הוסיפו משרה והתחילו לנהל את התהליך.':'Create an organization, publish a position and manage the process.'}</p></div><button className="outlineButton" onClick={onStart}>{he?'מתחילים כאן':'Get started'}</button></section><small>{he?'התאמת AI ואוטומציות חיצוניות ממתינות לחיבור ספקים.':'AI matching and external automations await provider connections.'}</small></section>}
