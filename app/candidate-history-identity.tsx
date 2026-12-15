'use client';
import type {CandidateCardContext} from '../lib/candidate-card-context';
import './candidate-activity.css';

export default function CandidateHistoryIdentity({name,lang,profile,coordinator}:{name:string;lang:'he'|'en';profile:CandidateCardContext|null;coordinator:string}){
 const t=(he:string,en:string)=>lang==='he'?he:en;
 return <header className="candidateHistoryIdentity">
  <span className="candidateHistoryAvatar" aria-hidden="true">{name.trim().split(/\s+/).slice(0,2).map(part=>Array.from(part)[0]).join('')}</span>
  <div className="candidateHistoryIdentityText">
   <div className="candidateHistoryName"><h2 dir="auto">{name}</h2></div>
   {profile?.headline&&<p dir="auto">{profile.headline}</p>}
   <dl className="candidateIdentityDetails">
    <div><dt>{t('רכז מטפל','Assigned recruiter')}</dt><dd><bdi>{coordinator}</bdi></dd></div>
    <div><dt>{t('זמינות','Availability')}</dt><dd><bdi>{profile?.availability?.trim()||t('לא צוינה','Not specified')}</bdi></dd></div>
    <div><dt>{t('רישיון נהיגה','Driving license')}</dt><dd><bdi>{profile?.driving_license?.trim()||t('לא צוין','Not specified')}</bdi></dd></div>
   </dl>
  </div>
 </header>;
}
