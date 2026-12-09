'use client';
import {useEffect,useRef} from 'react';
import BrandIcon from './brand-icon';
import BrandWordmark from './brand-wordmark';
import {publicAccountNavigation} from '../lib/public-account-navigation.mjs';
import LanguageLabel from './language-label';
import UiIcon from './ui-icon';
import './site-navigation.css';
type PublicView = 'jobs' | 'catalog' | 'companies' | 'employers' | 'employer-search' | 'employer-pricing';

export default function PublicHeader({lang,signedIn,onTab,onAuth,onLanguage,accountView='dashboard',variant='default',view='jobs',onEmployerCandidates,onOpenHiringWorkspace}:{
 variant?:'default'|'tech';
 view?:PublicView;
 accountView?:'dashboard'|'team'|'admin'|'client';
 lang:'he'|'en';signedIn:boolean;onTab:(tab:string)=>void;onAuth:()=>void;onLanguage:()=>void;
 onEmployerCandidates?:()=>void;
 onOpenHiringWorkspace?:()=>void;
}){
 const he=lang==='he',actions=publicAccountNavigation(accountView);
 const tech=variant==='tech';
 const employerMenu=useRef<HTMLDetailsElement>(null);
 const employerMenuTrigger=useRef<HTMLElement>(null);
 const openHiringWorkspace=view==='employers'?onOpenHiringWorkspace:undefined;
 useEffect(()=>{
  function closeOnOutsidePress(event:PointerEvent){
   const menu=employerMenu.current;
   if(menu?.open&&event.target instanceof Node&&!menu.contains(event.target))menu.open=false;
  }
  document.addEventListener('pointerdown',closeOnOutsidePress);
  return ()=>document.removeEventListener('pointerdown',closeOnOutsidePress);
 },[]);
 return <div className={'publicHeader'+(tech?' publicHeaderTech':view==='employer-search'?' employerSearchHeader':'')}>
  <a className="publicBrand" href="/" onClick={event=>{event.preventDefault();onTab('jobs')}} aria-label="hr-ai.tech"><BrandIcon/><BrandWordmark/></a>
  <nav dir={he?'rtl':'ltr'} aria-label={he?'ניווט ראשי':'Main navigation'}>
   <button onClick={()=>onTab('catalog')} aria-current={view==='catalog'?'page':undefined}>{he?'משרות':'Jobs'}</button>
   <button onClick={()=>onTab('companies')} aria-current={view==='companies'?'page':undefined}>{he?'חברות':'Companies'}</button>
   <button onClick={()=>onTab('career')}>{he?'AI לקריירה':'Career AI'}</button>
   <details className="publicEmployerMenu" ref={employerMenu}
    onBlur={event=>{if(event.relatedTarget&&!event.currentTarget.contains(event.relatedTarget))event.currentTarget.open=false}}
    onKeyDown={event=>{
     if(event.key!=='Escape'||!event.currentTarget.open)return;
     event.preventDefault();
     event.currentTarget.open=false;
     employerMenuTrigger.current?.focus();
    }}>
    <summary ref={employerMenuTrigger}>{he?'למעסיקים':'For employers'}<UiIcon name="chevron-down" size={15}/></summary>
    <ul>
     <li><a href="/?view=employers" aria-current={view==='employers'?'page':undefined}>{he?'סקירה למעסיקים':'Employer overview'}</a></li>
     <li><a href="/?view=employer-search" aria-current={view==='employer-search'?'page':undefined}>{he?'חיפוש מועמדים':'Candidate search'}</a></li>
     <li><a href="/employers/pricing" aria-current={view==='employer-pricing'?'page':undefined}>{he?'מחירים ותוכניות':'Plans and pricing'}</a></li>
     {onEmployerCandidates&&<li><button type="button" onClick={()=>{
      if(employerMenu.current)employerMenu.current.open=false;
      onEmployerCandidates();
     }}>{he?'מאגר הארגון':'Organization pool'}</button></li>}
    </ul>
   </details>
  </nav>
  <div className="publicActions" dir={he?'rtl':'ltr'}>
   <button className="langButton" title={he?'שינוי שפה: English':'Switch language: עברית'} aria-label={he?'שינוי שפה: English':'Switch language: עברית'} onClick={onLanguage}><LanguageLabel lang={lang}/></button>
   <button className="outlineButton" onClick={()=>signedIn?onTab(actions.account):onAuth()}>{signedIn?(he?'החשבון שלי':'My account'):(he?'התחברות':'Sign in')}</button>
   {openHiringWorkspace
    ? <button className="outlineButton employerWorkspaceAction" onClick={openHiringWorkspace}>{he?'פתיחת סביבת גיוס':'Open a hiring workspace'}</button>
    : <button className="gradientButton" onClick={()=>signedIn?onTab(actions.primary):onAuth()}>{signedIn?(he?actions.he:actions.en):(he?'יצירת פרופיל':'Create profile')}</button>}
  </div>
 </div>;
}
