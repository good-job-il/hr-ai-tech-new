'use client';
import BrandIcon from './brand-icon';
import BrandWordmark from './brand-wordmark';
import {publicAccountNavigation} from '../lib/public-account-navigation.mjs';
import LanguageLabel from './language-label';
import UiIcon from './ui-icon';
export default function PublicHeader({lang,signedIn,onTab,onAuth,onLanguage,accountView='dashboard',variant='default',employerSearch=false,employerSearchActive=false,onEmployerCandidates,onPostJob,onHelp}:{variant?:'default'|'mockup'|'tech';accountView?:'dashboard'|'team'|'admin'|'client';lang:'he'|'en';signedIn:boolean;onTab:(tab:string)=>void;onAuth:()=>void;onLanguage:()=>void;employerSearch?:boolean;employerSearchActive?:boolean;onEmployerCandidates?:()=>void;onPostJob?:()=>void;onHelp?:()=>void}){
 const he=lang==='he',actions=publicAccountNavigation(accountView),mockup=variant==='mockup',tech=variant==='tech';
 return <div className={'publicHeader'+(mockup?' publicHeaderMockup':tech?' publicHeaderTech':employerSearchActive?' employerSearchHeader':'')}>
  <a className="publicBrand" href="/" onClick={e=>{e.preventDefault();onTab('jobs')}} aria-label="hr-ai.tech"><BrandIcon/><BrandWordmark/></a>
  <nav dir={he?'rtl':'ltr'} aria-label={he?'ניווט ראשי':'Main navigation'}>
   {employerSearchActive?<><button onClick={()=>onTab('catalog')}>{he?'משרות':'Jobs'}</button>{onEmployerCandidates&&<button onClick={onEmployerCandidates}>{he?'מועמדים':'Candidates'}</button>}<a href="/employers/pricing">{he?'מחירים ותוכניות':'Plans and pricing'}</a><a href="/?view=employers">{he?'שירותים למעסיקים':'Employer services'}</a>{onHelp&&<button onClick={onHelp}>{he?'עזרה':'Help'}</button>}</>:<>
   <button onClick={()=>onTab('catalog')}>{he?'משרות':'Jobs'}</button>{!tech&&<button onClick={()=>onTab('companies')}>{he?'חברות':'Companies'}</button>}
   {tech?<><a href="#career">{he?'AI לקריירה':'Career AI'}</a><a href="#how">{he?'איך זה עובד?':'How it works'}</a><a href="#benefits">{he?'אודות':'About'}</a><span className="unpublishedLink" aria-disabled="true" title={he?'טרם פורסם':'Not published yet'}>{he?'בלוג':'Blog'}</span><a href="#resources">{he?'משאבים':'Resources'}</a><a className="employerNavLink" href="/?view=employers">{he?'למעסיקים':'For employers'}</a></>:mockup?<><a href="#benefits">{he?'אודות':'About'}</a><a href="#how">{he?'איך זה עובד':'How it works'}</a><span className="unpublishedLink" aria-disabled="true" title={he?'טרם פורסם':'Not published yet'}>{he?'בלוג':'Blog'}</span><button onClick={()=>onTab('support')}>{he?'צור קשר':'Contact'}</button></>:<><button onClick={()=>onTab('career')}>{he?'AI לקריירה':'Career AI'}</button><a className="employerNavLink" href="/?view=employers">{he?'למעסיקים':'For employers'}</a></>}
   </>}
   {(employerSearch||employerSearchActive)&&<a className={employerSearchActive?'activePublicSearch':'employerNavLink'} href="/?view=employer-search" aria-current={employerSearchActive?'page':undefined}><UiIcon name="search" size={16}/>{he?'חיפוש':'Search'}</a>}
  </nav>
  <div className="publicActions" dir={he?'rtl':'ltr'}><button className="langButton" title={he?'שינוי שפה: English':'Switch language: עברית'} aria-label={he?'שינוי שפה: English':'Switch language: עברית'} onClick={onLanguage}><LanguageLabel lang={lang}/></button><button className={mockup&&!signedIn?'gradientButton':'outlineButton'} onClick={()=>signedIn?onTab(actions.account):onAuth()}>{mockup&&!signedIn&&<UiIcon name="login"/>}{signedIn?(he?'החשבון שלי':'My account'):(he?((mockup||tech)?'התחברות':'כניסה'):'Sign in')}</button><button className={mockup&&!signedIn?'outlineButton':'gradientButton'} onClick={()=>employerSearchActive&&onPostJob?onPostJob():signedIn?onTab(actions.primary):onAuth()}>{tech&&!signedIn&&<UiIcon name="person-plus"/>}{employerSearchActive&&onPostJob?(he?'משרה חדשה':'New job'):signedIn?(he?actions.he:actions.en):((mockup||tech)?(he?'הרשמה כמועמד חדש':'Create profile'):(he?'יצירת פרופיל':'Create profile'))}</button></div>
 </div>;
}
