'use client';
import BrandIcon from './brand-icon';
import BrandWordmark from './brand-wordmark';
import {publicAccountNavigation} from '../lib/public-account-navigation.mjs';
import LanguageLabel from './language-label';
import UiIcon from './ui-icon';
import './site-navigation.css';
type PublicView = 'jobs' | 'catalog' | 'companies' | 'employers' | 'employer-search' | 'employer-pricing';

export default function PublicHeader({lang,signedIn,onTab,onAuth,onLanguage,accountView='dashboard',variant='default',view='jobs',onEmployerCandidates}:{
 variant?:'default'|'tech';
 view?:PublicView;
 accountView?:'dashboard'|'team'|'admin'|'client';
 lang:'he'|'en';signedIn:boolean;onTab:(tab:string)=>void;onAuth:()=>void;onLanguage:()=>void;
 onEmployerCandidates?:()=>void;
}){
 const he=lang==='he',actions=publicAccountNavigation(accountView);
 const tech=variant==='tech';
 const employerSection=['employers','employer-search','employer-pricing'].includes(view);
 return <div className={'publicHeader'+(tech?' publicHeaderTech':view==='employer-search'?' employerSearchHeader':'')}>
  <a className="publicBrand" href="/" onClick={event=>{event.preventDefault();onTab('jobs')}} aria-label="hr-ai.tech"><BrandIcon/><BrandWordmark/></a>
  <nav dir={he?'rtl':'ltr'} aria-label={he?'ניווט ראשי':'Main navigation'}>
   <button onClick={()=>onTab('catalog')} aria-current={view==='catalog'?'page':undefined}>{he?'משרות':'Jobs'}</button>
   <button onClick={()=>onTab('companies')} aria-current={view==='companies'?'page':undefined}>{he?'חברות':'Companies'}</button>
   <button onClick={()=>onTab('career')}>{he?'AI לקריירה':'Career AI'}</button>
   <a className="employerNavLink" href="/?view=employers" aria-current={view==='employers'?'page':undefined}>{he?'למעסיקים':'For employers'}</a>
   {employerSection&&<>
    <a className="employerNavLink" href="/?view=employer-search" aria-current={view==='employer-search'?'page':undefined}><UiIcon name="search" size={16}/>{he?'חיפוש מועמדים':'Candidate search'}</a>
    <a className="employerNavLink" href="/employers/pricing" aria-current={view==='employer-pricing'?'page':undefined}>{he?'מחירים ותוכניות':'Plans and pricing'}</a>
    {onEmployerCandidates&&<button onClick={onEmployerCandidates}>{he?'מאגר הארגון':'Organization pool'}</button>}
   </>}
  </nav>
  <div className="publicActions" dir={he?'rtl':'ltr'}>
   <button className="langButton" title={he?'שינוי שפה: English':'Switch language: עברית'} aria-label={he?'שינוי שפה: English':'Switch language: עברית'} onClick={onLanguage}><LanguageLabel lang={lang}/></button>
   <button className="outlineButton" onClick={()=>signedIn?onTab(actions.account):onAuth()}>{signedIn?(he?'החשבון שלי':'My account'):(he?'התחברות':'Sign in')}</button>
   <button className="gradientButton" onClick={()=>signedIn?onTab(actions.primary):onAuth()}>{signedIn?(he?actions.he:actions.en):(he?'יצירת פרופיל':'Create profile')}</button>
  </div>
 </div>;
}
