'use client';
import {WebsiteIntakeSettings} from './organization-website-intake';
import {countHiringCompanies} from '../lib/hiring-company-count.mjs';
import {withoutNiqqud} from '../lib/hebrew-text.mjs';
import {resolveWorkspaceView,workspaceViewNeedsSignIn,workspaceNavigationVisible} from '../lib/workspace-navigation.mjs';
import {candidateSearchList,type CandidateSearchEntry} from '../lib/recruitment-context';
import BrandIcon from './brand-icon';
import BrandWordmark from './brand-wordmark';
const OrganizationPortalConnections=dynamic(()=>import('./portal-organization-transition').then(m=>m.OrganizationPortalConnections));const OrganizationWhatsAppSettings=dynamic(()=>import('./organization-whatsapp-settings'));import OrganizationNavigation from './organization-navigation';import WorkspaceHeader from './workspace-header';import type {HiringTarget,RecruitmentListMemory} from '../lib/recruitment-context';import dynamic from 'next/dynamic';import {loadPublicCatalog,invalidatePublicCatalog} from '../lib/public-catalog';import {Fragment,useEffect,useState,useRef,useMemo} from 'react';
import type {JobEditorValues} from './job-editor';
import GuestApplication,{claimGuestApplications} from './guest-application';
import GuestApplicationCv from './guest-application-cv';
import type {Session} from '@supabase/supabase-js';
const Workspace=dynamic(()=>import('./workspace'));const JoinTeam=dynamic(()=>import('./team-invitations').then(m=>m.JoinTeam));import {useCapabilities} from '../lib/workspace-permissions';
import Landing from './landing';import PerformanceDiagnostics from './performance-diagnostics';import HiringCompanies from './hiring-companies';
const AccountPreferences=dynamic(()=>import('./account-preferences'));import {validAccountPhone} from '../lib/account-contact.mjs';
const AccountProfile=dynamic(()=>import('./account-profile'));const OrganizationReports=dynamic(()=>import('./organization-reports'));const OrganizationDaily=dynamic(()=>import('./organization-daily'));const OrganizationCandidates=dynamic(()=>import('./organization-candidates'));const OrganizationJobs=dynamic(()=>import('./organization-jobs'));const RecruitmentWorkspaceSettings=dynamic(()=>import('./recruitment-workspace-settings'));const OrganizationManagement=dynamic(()=>import('./organization-management'));import UiIcon from './ui-icon';import WorkspaceIdentity from './workspace-identity';
import {HeroSearch,FeaturedJobs,JobFields,type PublicSearch} from './public-discovery';const JobEditor=dynamic(()=>import('./job-editor'));const OrganizationDashboard=dynamic(()=>import('./organization-dashboard'));const CompanyDirectory=dynamic(()=>import('./company-directory'));import LanguageLabel from './language-label';import PublicHeader from './public-header';
import EmployerResponsiveness from './employer-responsiveness';
import JobDetail from './job-detail';import JobMatchBadge,{useJobMatches} from './job-match-badge';
import JobsCatalog from './jobs-catalog';
const CandidateDashboard=dynamic(()=>import('./dashboards').then(m=>m.CandidateDashboard));const CareerCenter=dynamic(()=>import('./dashboards').then(m=>m.CareerCenter));
const RecruitmentBoard=dynamic(()=>import('./recruitment-board'));
const AdminDashboard=dynamic(()=>import('./admin-dashboard'));
const Employers=dynamic(()=>import('./employers'));
const EmployerPricing=dynamic(()=>import('./employer-pricing'));
import {useCandidateSearchIndicator} from './candidate-job-searches';
const CandidateSearchAlerts=dynamic(()=>import('./candidate-job-searches').then(module=>module.CandidateSearchAlerts));
const Notifications=dynamic(()=>import('./notifications'));
import {applicationReceipt,applicationRouteDescription,candidateApplicationStage} from '../lib/candidate-application-status.mjs';
const ApplicationHistory=dynamic(()=>import('./application-history'));
import type {Job,Application} from './models';
import {jobCandidateFilters,jobKey} from './models';import {localizeJob} from '../lib/localized-job.mjs';const CompanyEditor=dynamic(()=>import('./company-profiles').then(m=>m.CompanyEditor));
const Interviews=dynamic(()=>import('./interviews'));
const Recovery=dynamic(()=>import('./recovery'));import JobShareDialog from './job-share-dialog';const Support=dynamic(()=>import('./support'));const CommercialWorkspace=dynamic(()=>import('./commercial-workspace'));import HelpDrawer from './help-drawer';
import {db} from '../lib/supabase';
import {isAuthorizedClient} from '../lib/client-account-context.mjs';
import {DEFAULT_LANGUAGE,LANGUAGE_KEY,explicitSiteLanguage,rememberSiteLanguage,restoreSiteLanguage,siteLanguageCopy,sitePageTitle} from '../lib/site-language.mjs';
import {filterJobs,stages} from '../lib/domain.mjs';
const words={he:{jobs:'משרות פתוחות',pipeline:'תהליך גיוס',mine:'המועמדויות שלי',team:'סביבת מגייס',settings:'חיבורים',title:'הצעד הבא שלך מתחיל כאן.',subtitle:'מקום אחד למצוא הזדמנויות, להגיש מועמדות ולהתקדם יחד.',search:'חיפוש תפקיד, חברה או מיקום',all:'כל סוגי המשרה',empty:'עדיין אין משרות פתוחות',emptySub:'משרות שיפורסמו על ידי ארגון מחובר יופיעו כאן.',signin:'כניסה לחשבון',email:'כתובת דוא״ל',password:'סיסמה (לפחות 8 תווים)',login:'כניסה',signup:'יצירת חשבון מועמד',logout:'יציאה',apply:'הגשת מועמדות',close:'סגירה',send:'שליחת מועמדות',letter:'כמה מילים עליך וההתאמה לתפקיד',offline:'מסד הנתונים טרם חובר. הרשמה, פרסום והגשות אינם זמינים.',loading:'טוען…',noApplications:'עדיין אין מועמדויות להצגה',publish:'פרסום משרה',org:'הקמת ארגון חדש',orgName:'שם הארגון',save:'שמירה',jobTitle:'שם התפקיד',location:'מיקום',description:'תיאור התפקיד',missing:'נדרש חיבור Supabase',connected:'חיבור מוגדר',error:'הפעולה לא הושלמה. נסה שוב.',done:'הפעולה נשמרה',signed:'בדוק את הדוא״ל לאישור ההרשמה, ולאחר מכן היכנס.',role:'להתחלת גיוס, היכנס והקם ארגון חדש.',full:'משרה מלאה',part:'משרה חלקית',contract:'חוזה',welcome:'בונים צוותים. פותחים אפשרויות.',details:'פרטי משרה',account:'החשבון שלי',metrics:'משרות זמינות',view:'עיון במשרות'},en:{jobs:'Open positions',pipeline:'Hiring pipeline',mine:'My applications',team:'Recruiter workspace',settings:'Connections',title:'Your next chapter starts here.',subtitle:'One place to discover opportunities, apply and move forward together.',search:'Search role, company or location',all:'All employment types',empty:'No open positions yet',emptySub:'Jobs published by a connected organization will appear here.',signin:'Sign in',email:'Email address',password:'Password (at least 8 characters)',login:'Sign in',signup:'Create candidate account',logout:'Sign out',apply:'Apply for this role',close:'Close',send:'Submit application',letter:'Tell us about yourself and your fit for this role',offline:'Database is not connected. Registration, publishing and applications are unavailable.',loading:'Loading…',noApplications:'No applications to show yet',publish:'Publish position',org:'Create a new organization',orgName:'Organization name',save:'Save',jobTitle:'Position title',location:'Location',description:'Job description',missing:'Supabase connection required',connected:'Connection configured',error:'Action failed. Please try again.',done:'Changes saved',signed:'Check your email to confirm registration, then sign in.',role:'To start hiring, sign in and create a new organization.',full:'Full-time',part:'Part-time',contract:'Contract',welcome:'Build teams. Open possibilities.',details:'Position details',account:'My account',metrics:'Available positions',view:'Explore positions'}};
export default function Home({initialLanguage=DEFAULT_LANGUAGE,initialView='jobs'}:{initialLanguage?:'he'|'en';initialView?:'jobs'|'employer-pricing'}={}){
 const detailSequence=useRef(0);const [detailLoading,setDetailLoading]=useState(false);const refreshSequence=useRef(0),hiringRefreshSequence=useRef(0),activeUser=useRef('');
 const [loadedUser,setLoadedUser]=useState('');
 const [availableOrganizations,setAvailableOrganizations]=useState<{id:string;name:string;kind:string}[]>([]);const [inviteToken,setInviteToken]=useState('');
 const [sharingJob,setSharingJob]=useState<Job|null>(null);
 const pendingApplicationJob=useRef<Job|null>(null);
 const jobReturnPosition=useRef<{view:string;top:number}|null>(null);
 const [completedApplication,setCompletedApplication]=useState<{userId:string;jobKey:string}|null>(null);
 const [publicSearch,setPublicSearch]=useState<PublicSearch>({query:'',location:'',category:''});const searchPublic=(s:PublicSearch)=>{setPublicSearch(s);setTab('catalog')};
 const [applicationPhone,setApplicationPhone]=useState(''),[applicationPhoneError,setApplicationPhoneError]=useState(''),[authReady,setAuthReady]=useState(!db),[authError,setAuthError]=useState(''),[recoveryOpen,setRecoveryOpen]=useState(false);const [accountType,setAccountType]=useState('candidate');
 const [pipelineScope,setPipelineScope]=useState('platform');
 const [storedSaved,setSaved]=useState<Set<string>>(new Set()),[storedPlatformAdmin,setPlatformAdmin]=useState(false),[deepLinkHandled,setDeepLinkHandled]=useState(false);
 const [category,setCategory]=useState('');const [workMode,setWorkMode]=useState('all');const [locationQuery,setLocationQuery]=useState('');const [storedTeamJobs,setTeamJobs]=useState<Job[]>([]);const [editing,setEditing]=useState<Job|null>(null);const [jobTotal,setJobTotal]=useState<number|null>(null);const [langReady,setLangReady]=useState(false);const [storedClient,setClient]=useState(false);const [storedRole,setRole]=useState('');const [lang,setLang]=useState<'he'|'en'>(initialLanguage);const t=words[lang];const [requestedTab,setRequestedTab]=useState<string>(initialView);const [helpRequest,setHelpRequest]=useState(0);const [session,setSession]=useState<Session|null>(null);const [jobs,setJobs]=useState<Job[]>([]);const [storedApps,setApps]=useState<Application[]>([]);const [storedOrg,setOrg]=useState<{id:string;name:string;kind:string}|null>(null);const [query,setQuery]=useState('');const [type,setType]=useState('all');const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(!!db);const [message,setMessage]=useState('');const [guestAuthEmail,setGuestAuthEmail]=useState('');const [modal,setModal]=useState<'auth'|'job'|null>(null);const [selected,setSelected]=useState<Job|null>(null);

 function selectLanguage(language:'he'|'en'){rememberSiteLanguage(window.localStorage,language);setLang(language)}
 useEffect(()=>{document.documentElement.lang=lang;document.documentElement.dir=siteLanguageCopy(lang).direction;if(!langReady)return;try{localStorage.setItem(LANGUAGE_KEY,lang)}catch{}document.cookie=LANGUAGE_KEY+'='+lang+'; Path=/; Max-Age=31536000; SameSite=Lax'+(window.location.protocol==='https:'?'; Secure':'')},[lang,langReady]);
 useEffect(()=>{if(langReady)document.title=sitePageTitle(lang,selected?localizeJob(selected,lang).title:requestedTab==='employer-search'?(lang==='he'?'חיפוש מועמדים':'Candidate search'):requestedTab==='employer-pricing'?(lang==='he'?'מחירים ותוכניות למעסיקים':'Pricing and plans for employers'):undefined)},[lang,langReady,selected,requestedTab]);
 useEffect(()=>{if(sharingJob||(!modal&&!selected))return;const previous=document.activeElement as HTMLElement;const handle=(e:KeyboardEvent)=>{if(e.key==='Escape'){if(modal==='auth'){pendingApplicationJob.current=null;setGuestAuthEmail('')}setModal(null);setSelected(null);setEditing(null)}if(e.key==='Tab'){const nodes=Array.from(document.querySelectorAll<HTMLElement>('.dialog button:not(:disabled),.dialog input,.dialog textarea,.dialog select,.detailFullOverlay button:not(:disabled),.detailFullOverlay a[href],.detailFullOverlay input:not(:disabled),.detailFullOverlay textarea'));const first=nodes[0],last=nodes[nodes.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}};document.addEventListener('keydown',handle);return()=>{document.removeEventListener('keydown',handle);previous?.focus({preventScroll:true})}},[modal,selected,sharingJob]);
 const localizedJobs=useMemo(()=>jobs.map(j=>localizeJob(j,lang)),[jobs,lang]);
 const jobMatches=useJobMatches(session?.user.id);
 activeUser.current=session?.user.id??'';const privateReady=loadedUser===activeUser.current;const saved=privateReady?storedSaved:new Set<string>(),platformAdmin=privateReady&&storedPlatformAdmin,teamJobs=privateReady?storedTeamJobs:[],client=privateReady&&storedClient,role=privateReady?(storedRole||(storedClient?'client':'')):'',apps=privateReady?storedApps:[],org=privateReady?storedOrg:null;
 function setTab(view:string){
  if(view==='client-portal'){window.location.href='/client-portal';return}
  if(view!=='employer-pricing'&&window.location.pathname==='/employers/pricing'){
   window.history.replaceState(null,'',view==='jobs'?'/':'/?view='+encodeURIComponent(view));
  }
  setRequestedTab(view)
 }
 const orgCapabilities=useCapabilities(org?.id);
 const navigationContext={signedIn:!!session,ready:privateReady,admin:!!platformAdmin,client,org,role,capabilities:orgCapabilities.list,capabilitiesLoading:orgCapabilities.loading,businessAccount:['employer','agency'].includes(session?.user.user_metadata?.account_type),businessOnboarding:['employer','agency'].includes(session?.user.user_metadata?.account_type)||['employer','agency'].includes(accountType)};
 const tab=resolveWorkspaceView(requestedTab,navigationContext);
 useEffect(()=>{
  const position=jobReturnPosition.current;
  if(selected||!position)return;
  jobReturnPosition.current=null;
  if(position.view!==tab)return;
  const frame=window.requestAnimationFrame(()=>window.scrollTo({top:position.top,behavior:'instant'}));
  return()=>window.cancelAnimationFrame(frame);
 },[selected,tab]);
 useEffect(()=>{window.scrollTo({top:0,behavior:'auto'})},[tab]);
 useEffect(()=>{setInviteToken(new URLSearchParams(window.location.search).get('invite')??'');const view=new URLSearchParams(window.location.search).get('view');if(view&&['jobs','catalog','employers','employer-search','companies','career','notifications','dashboard','workspace','admin','pipeline','mine','saved','support','join','team','settings','admin-orgs','admin-publications','admin-reports','admin-billing','org-work','org-candidates','org-jobs','org-interviews','org-team','org-clients','org-partnerships','org-rewards','org-company','org-recruitment-settings','org-reports','org-billing','org-connections','account-profile'].includes(view))setTab(view);let saved:string|null=null;try{saved=localStorage.getItem(LANGUAGE_KEY)}catch{}setLang(restoreSiteLanguage(saved,initialLanguage));setLangReady(true);if(!db)return;db.auth.getSession().then(({data})=>{setSession(data.session);setAuthReady(true)});const {data}=db.auth.onAuthStateChange((event,s)=>{setSession(s);if(event==='SIGNED_OUT')setTab('jobs')});return()=>data.subscription.unsubscribe()},[]);
 function readApplications(){return db!.from('applications').select('*,job:jobs(*,organization:organizations(name)),external:external_jobs(id,title,location,employment_type,description,responsibilities,requirements,benefits,department,verified_at)').order('created_at',{ascending:false});}
 async function refreshHiringApplications(){
   const user=session?.user.id,sequence=refreshSequence.current;
   if(!db||!user)return;
   const hiringSequence=++hiringRefreshSequence.current;
   const result=await readApplications();
   if(activeUser.current!==user||sequence!==refreshSequence.current||hiringSequence!==hiringRefreshSequence.current)return;
   if(result.error)throw result.error;
   setApps(current=>[...current.filter(application=>application.job?.organization_id!==org?.id),...(result.data??[]).filter(application=>application.job?.organization_id===org?.id) as unknown as Application[]]);
 }
 async function refresh(){
  if(!db)return;
  const user=session?.user,expectedUser=user?.id??'';
  const sequence=++refreshSequence.current;
  const current=()=>sequence===refreshSequence.current&&expectedUser===activeUser.current;
  setLoadedUser('');
  setLoading(true);
  setJobTotal(null);

  // The public catalog has its own loading state and cannot gate the workspace.
  const catalogReady=loadPublicCatalog().then(catalog=>{
   if(!current())return;
   setJobs(catalog.jobs);
   setJobTotal(catalog.count);
  }).catch(()=>{
   if(!current())return;
   setJobs([]);
   setMessage(t.error);
  }).finally(()=>{if(current())setLoading(false)});
  if(!user)return catalogReady;

  const applicationsReady=(async()=>{
   const claimsComplete=!user.email||await claimGuestApplications(user.email);
   if(!current())return null;
   if(!claimsComplete)setMessage(lang==='he'?'הגשת האורח התקבלה, אבל עדיין לא שויכה לחשבון. יש לוודא שאישרת את אותה כתובת מייל.':'Your guest application was received, but could not be linked. Check that you confirmed the same email address.');
   return readApplications();
  })();
  const savedReady=db.from('saved_jobs').select('job_id,external_job_id').eq('user_id',user.id).then(result=>result);
  const [admin,memberships]=await Promise.all([
   db.rpc('is_platform_admin'),
   db.from('memberships').select('role,organization:organizations(id,name,kind)').eq('user_id',user.id).eq('status','active'),
  ]);
  if(!current())return;
  if(admin.error||memberships.error){setMessage(t.error);return}

  const membershipRows=(memberships.data??[]).map(m=>({role:m.role,organization:(Array.isArray(m.organization)?m.organization[0]:m.organization) as unknown as {id:string;name:string;kind:string}|null}));
  const remembered=localStorage.getItem('hh-org-'+user.id);
  const chosen=admin.data===true?undefined:membershipRows.find(m=>m.organization?.id===remembered)??membershipRows[0];
  const organization=chosen?.organization??null;
  const [savedRows,applications,portal,team]=await Promise.all([
   savedReady,
   applicationsReady,
   admin.data!==true&&!organization?db.rpc('client_portal_data'):null,
   organization?db.from('jobs').select('*,organization:organizations(name)').eq('organization_id',organization.id).order('created_at',{ascending:false}):null,
  ]);
  if(!current())return;
  if(portal?.error){setMessage(t.error);return}

  setLoadedUser(expectedUser);
  setAvailableOrganizations(admin.data===true?[]:membershipRows.flatMap(m=>m.organization?[m.organization]:[]));
  setPlatformAdmin(admin.data===true);
  setRole(chosen?.role??'');
  setOrg(organization);
  setClient(portal?isAuthorizedClient(portal.data):false);
  if(savedRows.error)setMessage(t.error);
  else setSaved(new Set((savedRows.data??[]).map(r=>r.external_job_id?'external:'+r.external_job_id:'job:'+r.job_id)));
  if(team?.error)setMessage(t.error);
  else setTeamJobs((team?.data??[]) as Job[]);
  if(applications?.error)setMessage(t.error);
  else setApps((applications?.data??[]).map(r=>({...r,job:r.job??(r.external?{...r.external,type:r.external.employment_type??'unspecified',organization_id:'',organization:null,external:true}:null)})) as unknown as Application[]);
 }

 useEffect(()=>{setAvailableOrganizations([]);setSelected(null);setSharingJob(null);setMessage('');setModal(null);setSaved(new Set());setPlatformAdmin(false);setTeamJobs([]);setOrg(null);setRole('');setClient(false);setApps([]);void refresh()},[session?.user.id]);
 useEffect(()=>{if(!session||!privateReady||org||platformAdmin||client)return;const pending=pendingApplicationJob.current;if(!pending)return;pendingApplicationJob.current=null;setTab('catalog');void openJob(pending)},[session?.user.id,privateReady,org,platformAdmin,client]);
 useEffect(()=>{if(!authReady||!privateReady||deepLinkHandled||!jobs.length)return;const params=new URLSearchParams(window.location.search);const id=params.get('job');if(id){const job=jobs.find(j=>j.id===id&&!!j.external===(params.get('source')==='external'));if(job)void openJob(job);}setDeepLinkHandled(true)},[jobs,deepLinkHandled,authReady,privateReady]);
 async function saveJob(j:Job){if(!session){setSelected(null);setModal('auth');return}const field=j.external?'external_job_id':'job_id';if(saved.has(jobKey(j)))await action(()=>db!.from('saved_jobs').delete().eq('user_id',session.user.id).eq(field,j.id));else await action(()=>db!.from('saved_jobs').insert({user_id:session.user.id,[field]:j.id}))}
 async function openJob(j:Job){
  if(!selected)jobReturnPosition.current={view:tab,top:window.scrollY};
  if(!j.preview){setSelected(j);return}const sequence=++detailSequence.current;setDetailLoading(true);try{if(!db)throw Error('No connection');const r=j.external?await db.from('external_jobs').select('id,source_id,title,location,employment_type,description,responsibilities,requirements,benefits,localized_content,department,verified_at,source:job_sources(company)').eq('id',j.id).eq('publication_status','published').single():await db.from('jobs').select('*,organization:organizations(name)').eq('id',j.id).eq('status','open').single();if(sequence!==detailSequence.current)return;if(r.error||!r.data)throw Error('Unavailable');const full={...j,...r.data,_original:undefined,preview:false};setSelected(localizeJob(full as Job,lang))}catch{if(sequence===detailSequence.current)setMessage(lang==='he'?'לא ניתן לפתוח את המשרה כעת. ייתכן שכבר אינה זמינה.':'Unable to open this role. It may no longer be available.')}finally{if(sequence===detailSequence.current)setDetailLoading(false)}}
 function jobResumeUrl(job:Job){
  const url=new URL('/',window.location.origin);
  url.searchParams.set('job',job.id);
  if(job.external)url.searchParams.set('source','external');
  return url.href;
 }
 function requestApplicationAuth(job:Job){
  pendingApplicationJob.current=job;
  setAccountType('candidate');
  setAuthError('');
  setSelected(null);
  setModal('auth');
 }
 function shareJob(j:Job){setSharingJob(j)}

 async function saveOrganizationJob(id:string,values:JobEditorValues){
  if(!db||!org||!session)return false;
  const userId=session.user.id;
  setBusy(true);
  setMessage('');
  try{
   const {data,error}=await db.from('jobs').update(values).eq('id',id).eq('organization_id',org.id).select('*,organization:organizations(name)').single();
   if(error||!data)throw error??Error('Job update returned no record');
   invalidatePublicCatalog();
   void loadPublicCatalog().then(catalog=>{
    setJobs(catalog.jobs);
    setJobTotal(catalog.count);
   }).catch(()=>{});
   if(activeUser.current!==userId)return false;
   const updated=data as Job;
   setTeamJobs(current=>current.map(job=>job.id===id?updated:job));
   setApps(current=>current.map(application=>application.job?.id===id&&!application.external_job_id?{...application,job:updated}:application));
   setMessage(t.done);
   return true;
  }catch{
   if(activeUser.current===userId)setMessage(t.error);
   return false;
  }finally{
   if(activeUser.current===userId)setBusy(false);
  }
 }
 async function action(fn:()=>PromiseLike<{error:unknown}>,refreshCatalog=false){setBusy(true);setMessage('');try{const r=await fn();if(r.error){setMessage(t.error);return false}setMessage(t.done);if(refreshCatalog||tab==='team')invalidatePublicCatalog();await refresh();return true}catch{setMessage(t.error);return false}finally{setBusy(false)}}
 function startRecruiting(){setAccountType('employer');setTab('team');if(!session)setModal('auth')}
 function startPricingTrial(){if(session){startRecruiting();return}setAccountType('employer');setModal('auth')}
 async function auth(e:React.FormEvent<HTMLFormElement>){e.preventDefault();if(!db)return;const f=new FormData(e.currentTarget);const signup=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='signup';const resumeApplication=!!pendingApplicationJob.current;const resumeGuest=!!guestAuthEmail;const credentials={email:String(f.get('email')).trim(),password:String(f.get('password'))};setAuthError('');if(!credentials.email||!credentials.password){setAuthError(lang==='he'?'נדרשים דוא״ל וסיסמה.':'Email and password are required.');return}const contactName=String(f.get('full_name')??'').trim();if(signup&&accountType!=='candidate'&&!contactName){setAuthError(lang==='he'?'להרשמה עסקית נדרש שם מלא של איש הקשר הראשי.':'Business signup requires the primary contact’s full name.');e.currentTarget.querySelector<HTMLInputElement>('[name=full_name]')?.focus();return}const contactPhone=String(f.get('contact_phone')??'').trim();if(signup&&accountType!=='candidate'&&!validAccountPhone(contactPhone)){setAuthError(lang==='he'?'להרשמה עסקית נדרש טלפון תקין לאיש הקשר הראשי.':'Business signup requires a valid primary contact phone.');return}setBusy(true);try{const r=signup?await db.auth.signUp({...credentials,options:{...(resumeGuest?{emailRedirectTo:new URL('/?view=mine',window.location.origin).href}:accountType==='candidate'&&pendingApplicationJob.current?{emailRedirectTo:jobResumeUrl(pendingApplicationJob.current)}:{}),data:{account_type:accountType,language:lang,...(signup&&accountType!=='candidate'?{full_name:contactName,contact_phone:contactPhone}:{})}}}):await db.auth.signInWithPassword(credentials);setMessage(r.error?t.error:signup?t.signed:t.done);if(r.error)setAuthError(t.error);if(!r.error&&resumeGuest&&signup&&!r.data.session){setModal(null);setGuestAuthEmail('');setMessage(lang==='he'?'המועמדות התקבלה. להשלמת פתיחת החשבון, בדוק את המייל ופתח את קישור האימות באותו דפדפן.':'Your application was received. Check your email and open the confirmation link in this browser to finish creating your account.');return}if(!r.error&&(!signup||r.data.session)){setModal(null);if(resumeGuest){setGuestAuthEmail('');setTab('mine');return}if(resumeApplication||workspaceViewNeedsSignIn(requestedTab))return;const memberships=await db.from('memberships').select('organization_id').eq('user_id',r.data.user!.id).limit(1);setTab(new URLSearchParams(window.location.search).get('view')==='join'?'join':accountType!=='candidate'||['employer','agency'].includes(r.data.user?.user_metadata?.account_type)||(memberships.data?.length??0)>0?'team':'jobs')}}catch{setMessage(t.error)}finally{setBusy(false)}}
 const workMemory=useMemo<RecruitmentListMemory>(()=>({boards:new Map(),candidateScroll:{page:0,box:0},jobScroll:{page:0,box:0}}),[org?.id,session?.user.id]);
 const [sidebarVisit,setSidebarVisit]=useState(0);
 const [hiringTarget,setHiringTarget]=useState<{target?:HiringTarget;orgId:string;fromCandidates:boolean}>();
 useEffect(()=>{if(tab!=='org-jobs')setHiringTarget(undefined)},[tab]);
 const orgApplications=useMemo(()=>apps.filter(a=>a.job?.organization_id===org?.id&&!!org?.id),[apps,org?.id]);
 const navigateHiring=(view:string,target?:HiringTarget,fromCandidates=false)=>{setHiringTarget((target||fromCandidates)&&org?{target,orgId:org.id,fromCandidates}:undefined);setTab(view);};
 const openOrganizationSection=(view:string)=>{
   if(view==='org-jobs'){
     if(workMemory.jobs)workMemory.jobs={...workMemory.jobs,selected:'',tab:'candidates'};
     workMemory.jobScroll={page:0,box:0};
   }
   if(view==='org-candidates'){
     if(workMemory.candidates)workMemory.candidates={...workMemory.candidates,section:'pool',page:0};
     workMemory.candidateScroll={page:0,box:0};
   }
   const url=new URL(window.location.href);
   url.searchParams.delete('job');
   url.searchParams.delete('source');
   if(view==='jobs')url.searchParams.delete('view');
   else url.searchParams.set('view',view);
   url.hash='';
   window.history.replaceState(window.history.state,'',url);
   navigateHiring(view);
   setSelected(null);
   setSidebarVisit(visit=>visit+1);
   window.scrollTo({top:0,behavior:'instant'});
 };
 const validHiringTarget=hiringTarget?.orgId===org?.id?hiringTarget:undefined;
 const candidatesLink=['org-candidates','◇',lang==='he'?'מועמדים':'Candidates'];
 const jobsLink=['org-jobs','◇',lang==='he'?'משרות ותהליכים':'Jobs & processes'];
 const canOpenCandidateSearch=workspaceNavigationVisible('org-candidates',navigationContext);
 function openCandidateSearch(entry:CandidateSearchEntry){
   if(!canOpenCandidateSearch)return;
   workMemory.candidates=candidateSearchList(entry,workMemory.candidates);
   openOrganizationSection('org-candidates');
 }
 function openCandidateSearchForJob(job:Job){
   if(!canOpenCandidateSearch||!org||!teamJobs.some(item=>item.id===job.id&&item.organization_id===org.id))return;
   const entry=candidateSearchList({term:'',scope:'query',openFilters:true},workMemory.candidates);
   const advanced=jobCandidateFilters(job);
   if(job.salary_max!=null&&Number.isFinite(job.salary_max)&&job.salary_max>0)advanced.salary_ceiling=String(job.salary_max);
   openOrganizationSection('org-candidates');
   workMemory.candidates={...entry,advanced,sort:advanced.job_title?{key:'relevance',direction:'desc'}:entry.sort};
 }
 function openEmployerCandidateTools(section:'pool'|'saved'){
   if(!canOpenCandidateSearch)return;
   const entry=candidateSearchList({term:'',scope:'query',openFilters:false},workMemory.candidates);
   openOrganizationSection('org-candidates');
   workMemory.candidates={...entry,section,savedSearchesOpen:section==='pool'};
 }
 const organizationLinks=[['org-work','⌂',lang==='he'?'העבודה שלי':'My work'],...(org?.kind==='agency'?[candidatesLink,jobsLink]:[jobsLink,candidatesLink]),['org-interviews','◇',lang==='he'?'ראיונות ומשימות':'Interviews & tasks'],...(orgCapabilities.can('jobs.manage')&&org?.kind==='agency'?[['org-clients','◇',lang==='he'?'לקוחות':'Clients']]:[]),...(orgCapabilities.can('reports.read')?[['org-reports','◇',lang==='he'?'דוחות':'Reports']]:[]),...(orgCapabilities.can('jobs.manage')?[['org-partnerships','◇',lang==='he'?'שיתופי פעולה':'Partnerships']]:[]),...(orgCapabilities.can('team.configure')?[['org-team','◇',lang==='he'?'צוות והרשאות':'Team & permissions']]:[]),...(org?.kind==='agency'||orgCapabilities.can('rewards.read')?[['org-rewards','◇',lang==='he'?'תגמולים':'Rewards']]:[]),...(orgCapabilities.can('organization.manage')?[['org-company','◇',lang==='he'?'פרופיל החברה':'Company profile']]:[]),...(orgCapabilities.can('organization.manage')||role==='finance'?[['org-billing','◇',lang==='he'?'מנוי וחבילות':'Subscription & packages']]:[]),...(orgCapabilities.can('organization.manage')?[['org-recruitment-settings','⚙',lang==='he'?'שלבים ושדות בגיוס':'Recruitment stages & fields'],['org-connections','⚙',lang==='he'?'חיבורים':'Connections']]:[]),['jobs','◇',lang==='he'?'אתר המשרות':'Job site'] ].filter(([key])=>workspaceNavigationVisible(key,navigationContext));
 const organizationSidebar=!!org&&!platformAdmin;
 const accountView=platformAdmin?'admin' as const:client?'client' as const:org||['employer','agency'].includes(session?.user.user_metadata?.account_type)?'team' as const:'dashboard' as const;
 const appliedTo=(job:Job)=>completedApplication?.userId===session?.user.id&&completedApplication?.jobKey===jobKey(job)||apps.some(a=>a.candidate_id===session?.user.id&&(job.external?a.external_job_id===job.id:!a.external_job_id&&a.job?.id===job.id));
 const candidateAlerts=useCandidateSearchIndicator(privateReady&&!org&&!client&&!platformAdmin?session?.user.id:undefined,tab==='notifications');
 const visible=filterJobs(jobs,query,type,{category,workMode,location:locationQuery}) as Job[];const myApps=apps.filter(a=>a.candidate_id===session?.user.id);const teamApps=apps.filter(a=>a.job?.organization_id===org?.id);const typeLabel=(v:string)=>v==='unspecified'?(lang==='he'?'היקף משרה לא נמסר':'Employment type not specified'):v==='full-time'?t.full:v==='part-time'?t.part:t.contract;
 if(session&&!privateReady)return <><main className="accountLoading"><BrandIcon size={80} alt="hr-ai.tech"/><h1>{lang==='he'?'טוען את סביבת החשבון שלך…':'Loading your workspace…'}</h1><p dir="ltr">{session.user.email}</p><p role="status">{message||(lang==='he'?'מאמת הרשאות ושיוך לארגון':'Checking permissions and organization membership')}</p>{message&&<button onClick={()=>void refresh()}>{lang==='he'?'ניסיון נוסף':'Try again'}</button>}<button onClick={()=>void db?.auth.signOut()}>{t.logout}</button></main></>;
 return <>{session&&privateReady&&<AccountPreferences userId={session.user.id} onLanguage={language=>{if(!explicitSiteLanguage(window.localStorage))setLang(language)}} onContact={setApplicationPhone}/ >}<HelpDrawer openRequest={helpRequest} key={(session?.user.id??'public')+':'+(privateReady?(platformAdmin?'platform':org?.id??(client?'client':'candidate')):'loading')+':'+role} userId={privateReady?session?.user.id:undefined} lang={lang} context={session&&privateReady?{audience:platformAdmin?'platform':org?'organization':client?'client':'candidate',capabilities:orgCapabilities.list,kind:org?.kind,commercial:orgCapabilities.can('organization.manage')||role==='finance'}:{audience:'candidate'}} onSignIn={()=>setModal('auth')} onNavigate={view=>{if(view==='client-portal'){window.location.href='/client-portal';return}if(!session&&!['jobs','catalog','companies','career','support'].includes(view)){setModal('auth');return}setSelected(null);setTab(view)}} onLanguage={()=>selectLanguage(lang==='he'?'en':'he')}/><PerformanceDiagnostics/>{detailLoading&&<div className="overlay"><section className="dialog" role="status"><p>{lang==='he'?'טוען את פרטי המשרה…':'Loading job details…'}</p><button onClick={()=>{detailSequence.current++;setDetailLoading(false)}}>{lang==='he'?'ביטול':'Cancel'}</button></section></div>}<div className={['jobs','catalog','employers','employer-search','employer-pricing','companies'].includes(tab)?'shell publicMode':organizationSidebar?'shell organizationWorkspace':tab==='pipeline'?'shell recruiterMode':'shell'}><aside><a className="brand" href="/" onClick={e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();setSelected(null);window.history.replaceState(null,'','/');setTab('jobs')}} aria-label="hr-ai.tech home"><BrandIcon/><BrandWordmark/></a>{organizationSidebar&&org?<OrganizationNavigation name={org.name} items={organizationLinks} lang={lang} active={tab} onNavigate={openOrganizationSection}/>:<><div className="workspace">{lang==='he'?'מרחב העבודה שלך':'Your workspace'}</div><nav>{(platformAdmin?[['admin','◇',lang==='he'?'סקירה כללית':'Overview'],['admin-orgs','▦',lang==='he'?'ארגונים':'Organizations'],['admin-billing','◇',lang==='he'?'מנויים וחבילות':'Subscriptions & packages'],['admin-publications','◇',lang==='he'?'משרות ופרסום':'Jobs & publishing'],['support','?',lang==='he'?'פניות משתמשים':'User requests'],['admin-reports','◇',lang==='he'?'דוחות':'Reports'],['settings','⚙',lang==='he'?'הגדרות':'Settings']]:client?[['client-portal','employers',lang==='he'?'פורטל לקוח':'Client portal'],['account-profile','person',lang==='he'?'החשבון שלי':'My account']]:[['dashboard','⌂',lang==='he'?'לוח בקרה אישי':'My dashboard'],['jobs','◈',t.jobs],['mine','▤',t.mine],['saved','☆',lang==='he'?'משרות שמורות':'Saved jobs'],['workspace','◇',accountView==='team'?(lang==='he'?'פרופיל, מאגר וצוות':'Profile, candidates & team'):(lang==='he'?'הפרופיל וקורות החיים שלי':'My profile & CV')],['notifications','♧',lang==='he'?'התראות':'Notifications'],['career','✧',lang==='he'?'מרכז הקריירה':'Career center']]).filter(([key])=>workspaceNavigationVisible(key,navigationContext)).map(([key,icon,label])=><Fragment key={key}><button className={tab===key?'active':''} aria-current={tab===key?'page':undefined} onClick={()=>{if(key==='client-portal'){window.location.href='/client-portal';return}setTab(key);setSelected(null)}}><span><UiIcon name={({admin:"dashboard","admin-orgs":"team","admin-billing":"briefcase","admin-publications":"jobs","admin-reports":"chart","org-work":"tasks","org-candidates":"person","org-jobs":"jobs","org-interviews":"interviews","org-team":"team","org-clients":"employers","org-partnerships":"share","org-rewards":"chart","org-company":"employers","org-reports":"chart"} as Record<string,string>)[key]??key}/></span>{label}{key==='notifications'&&candidateAlerts>0&&<small className="badge">{candidateAlerts}</small>}</button></Fragment>)}</nav><div className="asideBottom"><div className="smallLogo"><BrandIcon className="smallBrandIcon" size={32}/></div><p>{t.welcome}</p><small>hr-ai.tech</small></div></>}</aside><main>{!['jobs','catalog','employers','employer-search','employer-pricing','companies'].includes(tab)&&<WorkspaceHeader cardTitle={tab==='org-candidates'?(lang==='he'?'כרטיס מועמד':'Candidate card'):undefined} title={({'account-profile':lang==='he'?'החשבון שלי':'My account','org-work':lang==='he'?'העבודה שלי':'My work','org-candidates':lang==='he'?'מועמדים':'Candidates','org-jobs':lang==='he'?'משרות ותהליכים':'Jobs & processes','org-interviews':lang==='he'?'ראיונות ומשימות':'Interviews & tasks','org-team':lang==='he'?'צוות והרשאות':'Team & permissions','org-clients':lang==='he'?'לקוחות':'Clients','org-partnerships':lang==='he'?'שיתופי פעולה':'Partnerships','org-rewards':lang==='he'?'תגמולים':'Rewards','org-company':lang==='he'?'פרופיל החברה':'Company profile','org-billing':lang==='he'?'מנוי וחבילות':'Subscription & packages','org-reports':lang==='he'?'דוחות':'Reports','org-connections':lang==='he'?'חיבורים':'Connections','org-recruitment-settings':lang==='he'?'שלבים ושדות בגיוס':'Recruitment stages & fields','admin-orgs':lang==='he'?'ארגונים':'Organizations','admin-billing':lang==='he'?'מנויים וחבילות':'Subscriptions & packages','admin-publications':lang==='he'?'משרות ופרסום':'Jobs & publishing','admin-reports':lang==='he'?'דוחות':'Reports',dashboard:lang==='he'?'לוח בקרה אישי':'My dashboard',saved:lang==='he'?'משרות שמורות':'Saved jobs',career:lang==='he'?'מרכז הקריירה':'Career center',admin:lang==='he'?'ניהול מערכת':'System administration',notifications:lang==='he'?'התראות':'Notifications',jobs:t.jobs,mine:t.mine,pipeline:t.pipeline,team:t.team,support:platformAdmin?(lang==='he'?'פניות משתמשים':'User requests'):(lang==='he'?'פניות לצוות':'Team requests'),settings:t.settings,workspace:accountView==='team'?(lang==='he'?'הפרופיל והמאגר':'Profile & candidates'):(lang==='he'?'הפרופיל וקורות החיים שלי':'My profile & CV')} as Record<string,string>)[tab]??t.settings} scope={platformAdmin?(lang==='he'?'ניהול הפלטפורמה':'Platform administration'):org?org.name:session?(lang==='he'?'המרחב האישי':'Personal workspace'):'hr-ai.tech'} icon={platformAdmin?'admin':org?'jobs':'person'} identity={<>{session&&privateReady&&<WorkspaceIdentity variant="header" userId={session.user.id} email={session.user.email??''} fallbackName={withoutNiqqud(session.user.user_metadata?.full_name??session.user.user_metadata?.name??'')} role={role} admin={!!platformAdmin} lang={lang} onProfile={()=>setTab('account-profile')}/> }</>}>{session&&privateReady&&availableOrganizations.length>1&&<select aria-label={lang==='he'?'בחירת סביבת עבודה':'Choose workspace'} value={org?.id??''} onChange={async e=>{localStorage.setItem('hh-org-'+session.user.id,e.target.value);setSelected(null);await refresh()}}>{availableOrganizations.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select>}<button className="language" onClick={()=>selectLanguage(lang==='he'?'en':'he')}><LanguageLabel lang={lang}/></button>{session?<button onClick={()=>void db?.auth.signOut()}>{t.logout}</button>:<button className="dark" onClick={()=>setModal('auth')}>{t.signin} ↗</button>}</WorkspaceHeader>}<div className="content">{message&&<div role="status" className="message">{message}<button aria-label={t.close} onClick={()=>setMessage('')}>×</button></div>}{!db&&<div className="connection"><span>◌</span>{t.offline}<button onClick={()=>setTab('settings')}>{t.settings} ↗</button></div>}

 {tab==='account-loading'&&<p role="status">{lang==='he'?'טוען את סביבת העבודה…':'Loading workspace…'}</p>}
 {authReady&&!session&&workspaceViewNeedsSignIn(requestedTab)&&<section className="workspaceSignInPrompt detailPanel">
   <strong>{lang==='he'?'התחברו כדי לפתוח את המסך שביקשתם':'Sign in to open the page you requested'}</strong>
   <button className="gradientButton" onClick={()=>{setAuthError('');setModal('auth')}}>{lang==='he'?'התחברות':'Sign in'}</button>
 </section>}
 {['jobs','catalog','employers','employer-search','employer-pricing','companies'].includes(tab)&&<PublicHeader accountView={accountView} lang={lang} signedIn={!!session} view={tab as 'jobs'|'catalog'|'employers'|'employer-search'|'employer-pricing'|'companies'} onOpenHiringWorkspace={startRecruiting} onTab={key=>setTab(platformAdmin&&['dashboard','team','mine'].includes(key)?'admin':key)} onAuth={()=>setModal('auth')} onLanguage={()=>selectLanguage(lang==='he'?'en':'he')}/>}
 {tab==='jobs'&&<Landing hiringCompanyCount={countHiringCompanies(jobs)} onHelp={()=>setHelpRequest(n=>n+1)} companies={<HiringCompanies jobs={jobs} lang={lang} onAll={()=>setTab('companies')}/>} heroSearch={<HeroSearch jobs={jobs} lang={lang} onSearch={searchPublic}/>} featured={<FeaturedJobs loading={loading} matches={session?jobMatches:undefined} jobs={localizedJobs} lang={lang} onOpen={j=>void openJob(j)} onAll={()=>setTab('catalog')} onSave={j=>void saveJob(j)} onShare={j=>void shareJob(j)} saved={saved}/>} fields={<JobFields jobs={jobs} lang={lang} onSearch={searchPublic}/>} connected={jobTotal!==null} lang={lang} signedIn={!!session} jobCount={jobTotal??0} onLanguage={()=>selectLanguage(lang==='he'?'en':'he')} onAuth={()=>session?setTab(platformAdmin?'admin':client?'client-portal':org||['employer','agency'].includes(session.user.user_metadata?.account_type)?'team':'dashboard'):setModal('auth')} onTab={key=>setTab(key==='team'&&!session?'employers':key)}><JobsCatalog matches={session?jobMatches:undefined} initialSearch={publicSearch} jobs={localizedJobs} loading={loading} lang={lang} onOpen={j=>void openJob(j)} onSave={j=>void saveJob(j)} saved={saved} onShare={j=>void shareJob(j)}/></Landing>}

 {tab==='companies'&&<CompanyDirectory lang={lang} jobs={localizedJobs} loading={loading} onOpen={j=>void openJob(j)} onSave={j=>void saveJob(j)} onShare={j=>void shareJob(j)} saved={saved}/>}
 {tab==='catalog'&&<JobsCatalog candidateId={privateReady&&!org&&!client&&!platformAdmin?session?.user.id:undefined} onEditProfile={()=>setTab('workspace')} canSaveSearch={!!session&&privateReady&&!org&&!client&&!platformAdmin} matches={session?jobMatches:undefined} initialSearch={publicSearch} jobs={localizedJobs} loading={loading} lang={lang} onOpen={j=>void openJob(j)} onSave={j=>void saveJob(j)} saved={saved} onShare={j=>void shareJob(j)}/>}
 {tab==='dashboard'&&session&&<CandidateDashboard key={session.user.id} userId={session.user.id} apps={myApps} jobs={jobs} saved={saved} lang={lang} onOpen={j=>void openJob(j)} onTab={key=>setTab(platformAdmin&&['dashboard','team','mine'].includes(key)?'admin':key)}/>}
 {tab==='saved'&&session&&<JobsCatalog onBrowse={()=>setTab('catalog')} matches={session?jobMatches:undefined} heading={lang==='he'?'המשרות ששמרתי':'My saved jobs'} jobs={jobs.filter(j=>saved.has(jobKey(j)))} loading={loading} lang={lang} onOpen={j=>void openJob(j)} onSave={j=>void saveJob(j)} saved={saved} onShare={j=>void shareJob(j)}/>}
 {tab==='notifications'&&session&&privateReady&&!org&&!client&&!platformAdmin&&<CandidateSearchAlerts key={session.user.id} lang={lang} onSearch={searchPublic} onJob={job=>void openJob(job)}/>}
 {tab==='notifications'&&session&&<Notifications userId={session.user.id} lang={lang} onClientFeedback={()=>setTab('org-jobs')} onApplication={()=>setTab(org||platformAdmin?'pipeline':'mine')}/>}
 {tab==='support'&&session&&<Support key={session.user.id} userId={session.user.id} admin={platformAdmin} lang={lang}/>}{tab==='support'&&!session&&<section><h1>{lang==='he'?'עזרה ופניות':'Help and requests'}</h1><button onClick={()=>setModal('auth')}>{t.signin}</button></section>}
 {tab==='join'&&<JoinTeam token={inviteToken} userId={session?.user.id} email={session?.user.email} lang={lang} onAuth={()=>setModal('auth')} onJoined={async org=>{if(!session)return;localStorage.setItem('hh-org-'+session.user.id,org);await refresh();setTab('team')}}/>}{tab==='career'&&<CareerCenter lang={lang} onAuth={()=>setModal('auth')}/>}
 {(tab==='employers'||tab==='employer-search')&&<Employers searchOnly={tab==='employer-search'} key={org?.id??'public'} jobs={teamJobs.filter(job=>job.organization_id===org?.id)} lang={lang} organizationSearch={!!org&&canOpenCandidateSearch} residenceOrganization={canOpenCandidateSearch&&orgCapabilities.can('candidates.write')?org?.id:undefined} onSearchJob={org&&canOpenCandidateSearch?openCandidateSearchForJob:undefined} onCandidateTools={org&&canOpenCandidateSearch?openEmployerCandidateTools:undefined} savedSearchOwner={org&&session?{org:org.id,kind:org.kind,userId:session.user.id}:undefined}/>}
 {tab==='employer-pricing'&&<EmployerPricing lang={lang} onStart={startPricingTrial}/>}
 {['admin','admin-orgs','admin-publications','admin-reports','admin-billing'].includes(tab)&&platformAdmin&&<AdminDashboard key={session?.user.id} lang={lang} mode={tab} onNavigate={setTab}/>}
 {tab==='pipeline'&&session&&<><p className="message">{lang==='he'?'מועמדויות למשרות מיובאות מטופלות ידנית בידי מנהל הפיילוט. אין העברה אוטומטית למעסיקים.':'Imported applications are handled manually by the pilot administrator. No automatic forwarding to employers.'}</p>{platformAdmin&&org&&<label>{lang==='he'?'סביבת טיפול':'Handling workspace'}<select value={pipelineScope} onChange={e=>setPipelineScope(e.target.value)}><option value="platform">{lang==='he'?'מועמדויות למשרות מיובאות':'Imported applications'}</option><option value="organization">{org.name}</option></select></label>}{(org&&(!platformAdmin||pipelineScope==='organization')?<RecruitmentBoard key={session.user.id+':'+org.id} apps={teamApps} jobs={teamJobs} lang={lang} orgId={org.id} userId={session.user.id} role={role} onRefresh={refresh}/>:platformAdmin?<RecruitmentBoard key={session.user.id+':platform'} apps={apps.filter(a=>!!a.external_job_id)} jobs={jobs.filter(j=>j.external)} lang={lang} orgId="" userId={session.user.id} role="admin" onRefresh={refresh}/>:<p>{t.role}</p>)}</>}
 {tab==='mine'&&session&&<section><h1>{t.mine}</h1>{!myApps.length&&<div className="empty">{t.noApplications} <button className="gradientButton" onClick={()=>setTab('catalog')}>{lang==='he'?'חיפוש משרות':'Find jobs'}</button></div>}{myApps.map(a=><article className="detailPanel myApplication" key={a.id}><div className="sectionHead"><h2 dir="auto">{a.job?.title??(lang==='he'?'המשרה אינה זמינה כעת':'Position unavailable')}</h2><span className="badge workflowStatus" data-stage={a.status}>{candidateApplicationStage(a.status,!!a.external_job_id,lang)}</span></div><small>{lang==='he'?'הוגשה':'Submitted'} · {new Date(a.created_at).toLocaleString(lang==='he'?'he-IL':'en-US')}</small><p className="prewrap">{a.cover_letter}</p><p className="muted">{applicationRouteDescription(!!a.external_job_id,lang)}</p>{(a.status==='interview'||a.status==='offer')&&<p className="workflowNext">{a.status==='interview'?(lang==='he'?'הצעד הבא: לבדוק את פרטי הראיון':'Next step: review the interview details'):(lang==='he'?'הצעד הבא: לבדוק אם התקבלו פרטי הצעה בהודעות':'Next step: check your messages for offer details')}</p>}{a.guest_email&&<GuestApplicationCv key={a.id} id={a.id} lang={lang}/>}<Interviews applicationId={a.id} lang={lang} canEdit={false}/><ApplicationHistory id={a.id} userId={session.user.id} lang={lang} candidateRoute={a.external_job_id?"platform":"organization"}/>{!['hired','rejected','withdrawn'].includes(a.status)&&<button disabled={busy} onClick={()=>void action(()=>db!.rpc('withdraw_application',{application:a.id}))}>{lang==='he'?'ביטול מועמדות':'Withdraw application'}</button>}</article>)}</section>}
 {tab==='team'&&<section><h1>{t.team}</h1>{org&&<OrganizationDashboard org={org.id} role={role} lang={lang} onTab={key=>setTab(platformAdmin&&['dashboard','team','mine'].includes(key)?'admin':key)}/>}{!session?<><p>{t.role}</p><button className="dark" disabled={!db} onClick={()=>{setAccountType('employer');setModal('auth')}}>{t.signin}</button></>:org?<><div className="organization"><div><small>{lang==='he'?'הארגון שלך':'YOUR ORGANIZATION'}</small><h2 dir="auto">{org.name}</h2></div><button className="dark" disabled={!orgCapabilities.can('jobs.manage')} onClick={()=>{setEditing(null);setModal('job')}}>{t.publish} +</button></div>{orgCapabilities.can('organization.manage')&&<CompanyEditor orgId={org.id} defaultName={org.name} lang={lang}/>} <div id="organization-jobs"><h2>{lang==='he'?'משרות הארגון':'Organization jobs'}</h2>{!teamJobs.length&&<p>{lang==='he'?'טרם נוספו משרות לארגון':'No organization jobs yet'}</p>}{teamJobs.map(j=><article className="application" key={j.id}><div><h3 dir="auto">{j.title}</h3><p><bdi dir="auto">{j.location}</bdi></p></div><button disabled={busy||!orgCapabilities.can('jobs.manage')} onClick={()=>{setEditing(j);setModal('job')}}>{lang==='he'?'עריכה':'Edit'}</button><button disabled={busy||!orgCapabilities.can('jobs.manage')} onClick={()=>void action(()=>db!.from('jobs').update({status:(j as Job & {status:string}).status==='closed'?'open':'closed'}).eq('id',j.id))}>{(j as Job & {status:string}).status==='closed'?(lang==='he'?'פתיחת משרה מחדש':'Reopen position'):(lang==='he'?'סגירת משרה':'Close position')}</button></article>)}</div></>:<form className="panel" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);await action(()=>db!.rpc('create_organization_with_contact',{org_name:String(f.get('name')).trim(),org_kind:String(f.get('kind')),phone:String(f.get('contact_phone')).trim()}))}}><h2>{lang==='he'?'פתיחת סביבת גיוס':'Set up your hiring workspace'}</h2><label>{lang==='he'?'למי אתם מגייסים?':'Who do you recruit for?'}<select name="kind" required defaultValue={session.user.user_metadata?.account_type==='agency'?'agency':''}><option value="">{lang==='he'?'בחרו איך אתם עובדים':'Choose how you recruit'}</option><option value="employer">{lang==='he'?'לארגון שלנו':'Our organization'}</option><option value="agency">{lang==='he'?'גם עבור לקוחות':'For clients as well'}</option></select><small>{lang==='he'?'גיוס עבור לקוחות מוסיף כלים לניהול לקוחות, הפניות ומשוב.':'Recruiting for clients adds tools for client management, referrals and feedback.'}</small></label><label>{t.orgName}<input name="name" required maxLength={120}/></label><label>{lang==='he'?'טלפון לאיש הקשר הראשי *':'Primary contact phone *'}<input name="contact_phone" type="tel" required dir="ltr" maxLength={40} defaultValue={applicationPhone}/></label><button className="dark" disabled={busy}>{t.save}</button></form>}</section>}
 {org&&session&&!platformAdmin&&<Fragment key={sidebarVisit}>
 {tab==='org-recruitment-settings'&&orgCapabilities.can('organization.manage')&&<RecruitmentWorkspaceSettings key={org.id} org={org.id} lang={lang}/>}
 {tab==='org-connections'&&orgCapabilities.can('organization.manage')&&<OrganizationPortalConnections org={org.id} lang={lang}/>}
 {['org-work','org-interviews'].includes(tab)&&<OrganizationDaily key={org.id+tab} org={org} userId={session.user.id} lang={lang} applications={orgApplications} onNavigate={navigateHiring} onCandidateSearch={canOpenCandidateSearch?openCandidateSearch:undefined} interviewsOnly={tab==='org-interviews'}/>}
 {tab==='org-candidates'&&<OrganizationCandidates key={org.id+":"+session.user.id} org={org} userId={session.user.id} lang={lang} jobs={teamJobs} memory={workMemory} onPipeline={target=>navigateHiring('org-jobs',target,true)}/>}
 {tab==='org-jobs'&&<OrganizationJobs key={org.id+':'+session.user.id} memory={workMemory} onCandidateSearch={canOpenCandidateSearch?openCandidateSearchForJob:undefined} target={validHiringTarget?.target} onReturn={validHiringTarget?.fromCandidates?()=>navigateHiring('org-candidates'):undefined} initialJob={typeof window!=='undefined'?new URLSearchParams(window.location.search).get('job')??'':''} jobs={teamJobs} apps={orgApplications} orgId={org.id} orgKind={org.kind} userId={session.user.id} role={role} lang={lang} busy={busy} onRefresh={refreshHiringApplications} onAdd={orgCapabilities.can('jobs.manage')?()=>{setEditing(null);setModal('job')}:undefined} onSaveEdit={orgCapabilities.can('jobs.manage')?saveOrganizationJob:undefined}/>}
 {['org-team','org-clients','org-partnerships','org-rewards','org-company'].includes(tab)&&<OrganizationManagement key={org.id+tab} org={org} userId={session.user.id} role={role} lang={lang} section={tab}/>}
 {tab==='org-connections'&&orgCapabilities.can('organization.manage')&&<WebsiteIntakeSettings key={org.id+':website'} org={org.id} lang={lang}/>}
 {tab==='org-connections'&&orgCapabilities.can('organization.manage')&&<OrganizationWhatsAppSettings key={org.id} org={org.id} lang={lang}/>}
 {tab==='org-billing'&&<CommercialWorkspace key={org.id} org={org.id} lang={lang} onHelp={()=>window.dispatchEvent(new Event('hh-open-help'))}/>}
 {tab==='org-reports'&&orgCapabilities.can('reports.read')&&<OrganizationReports org={org} apps={apps.filter(a=>a.job?.organization_id===org.id)} jobs={teamJobs} lang={lang}/>} 
 </Fragment>}
 {tab==='account-profile'&&session&&<AccountProfile candidateSearchPreferences={!org&&!client&&!platformAdmin&&!navigationContext.businessAccount} key={session.user.id} userId={session.user.id} admin={!!platformAdmin} role={role} org={org} email={session.user.email??''} name={withoutNiqqud(session.user.user_metadata?.full_name??session.user.user_metadata?.name??'')} lang={lang} onLanguage={selectLanguage} onBack={()=>{if(client){window.location.href='/client-portal';return}setTab(platformAdmin?'admin':org?'org-work':'dashboard')}} onSaved={async()=>{}}/>}
 {tab==='workspace'&&(session?<Workspace key={session.user.id+':'+(org?.id??'')} userId={session.user.id} lang={lang} org={org} role={role} guestApplicationId={myApps.find(a=>a.guest_email)?.id}/>:<button disabled={!db} onClick={()=>setModal('auth')}>{t.signin}</button>)}
 {tab==='settings'&&<section><h1>{t.settings}</h1><div className="panel"><h2>{lang==='he'?'סביבת העבודה':'hr-ai.tech workspace'}</h2><span className="badge">{db?t.connected:t.missing}</span><p>{lang==='he'?'הגישה לפרטי חשבון, מועמדויות ומידע ארגוני נקבעת לפי ההרשאות של כל חשבון.':'Access to account details, applications and organization data depends on your account permissions.'}</p></div><div className="panel"><h2>{lang==='he'?'חיבורים נוספים':'Additional integrations'}</h2><p>{lang==='he'?'קורות חיים, שמירת משרות, הגשות והודעות בתוך המערכת מחוברים למסד. דוא״ל עסקי, יומן, תשלומים וספק AI טרם חוברו.':'CV uploads, saved jobs, applications and in-app messages are connected to the database. Business email, calendar, payments and an AI provider are not connected.'}</p></div></section>}
 <Recovery lang={lang} requested={recoveryOpen} onClose={()=>setRecoveryOpen(false)}/><footer><bdi dir="ltr">© hr-ai.tech</bdi><span dir="ltr">PEOPLE FIRST. ALWAYS.</span></footer></div></main></div>
 {selected&&<div className="detailFullOverlay" role="dialog" aria-modal="true" aria-label={t.details}><JobDetail responsiveness={session&&privateReady&&accountView==='dashboard'&&!selected.external&&selected.id?<EmployerResponsiveness key={session.user.id+':'+selected.id} jobId={selected.id} lang={lang}/>:undefined} match={session?<JobMatchBadge job={selected} matches={jobMatches} lang={lang}/>:undefined} job={localizeJob(selected,lang)} lang={lang} onClose={()=>setSelected(null)} saved={saved.has(jobKey(selected))} onSave={()=>void saveJob(selected)} onShare={()=>void shareJob(selected)} related={jobs.filter(j=>j.id!==selected.id&&(j.category===selected.category||j.location===selected.location)).slice(0,3)} onOpen={j=>void openJob(j)} application={appliedTo(selected)?<div className="workflowNext" role="status"><strong>{applicationReceipt(!!selected.external,lang)}</strong><button type="button" className="gradientButton" onClick={()=>{setSelected(null);setTab('mine')}}>{t.mine}</button></div>:!session?<GuestApplication key={jobKey(selected)} job={selected} lang={lang} onSignIn={()=>requestApplicationAuth(selected)} onAccount={email=>{setSelected(null);setAccountType('candidate');setGuestAuthEmail(email);setAuthError('');setModal('auth')}}/>:(<form onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);setApplicationPhoneError('');if(!validAccountPhone(applicationPhone)){setApplicationPhoneError(lang==='he'?'נדרש טלפון תקין ליצירת קשר לפני הגשה.':'A valid contact phone is required before applying.');return}if(busy)return;setBusy(true);const contact=await db!.rpc('save_my_contact_phone',{phone:applicationPhone}).then(result=>result,()=>({error:true}));if(contact.error){setBusy(false);setApplicationPhoneError(lang==='he'?'שמירת הטלפון נכשלה. המועמדות טרם נשלחה.':'Unable to save your phone. The application has not been sent.');return}if(await action(()=>db!.from('applications').insert({[selected.external?'external_job_id':'job_id']:selected.id,candidate_id:session.user.id,cover_letter:String(f.get('letter'))}))){setCompletedApplication({userId:session.user.id,jobKey:jobKey(selected)})}}}>{selected.external&&<p>{lang==='he'?'ההגשה תישמר במערכת לטיפול צוות הפלטפורמה. לא תישלח אוטומטית למעסיק.':'Your application will be stored in hr-ai.tech for the platform team. It will not be automatically sent to the employer.'}</p>}{session&&<label>{lang==='he'?'טלפון ליצירת קשר *':'Contact phone *'}<input type="tel" required dir="ltr" maxLength={40} value={applicationPhone} onChange={e=>setApplicationPhone(e.target.value)}/><small>{lang==='he'?'נדרש לצורך המועמדות; אינו משמש להתחברות ואינו מאומת ב־SMS.':'Required for your application, not for sign-in; not SMS verified.'}</small></label>}{applicationPhoneError&&<p role="alert">{applicationPhoneError}</p>}<label>{t.letter}<textarea name="letter" required={!!session} maxLength={5000}/></label><button className="dark" disabled={!db||busy}>{busy?(lang==='he'?'שולח מועמדות…':'Sending application…'):t.send}</button></form>)}/></div>}
 {sharingJob&&<JobShareDialog job={sharingJob} lang={lang} onClose={()=>setSharingJob(null)}/>}
 {modal&&<div className="overlay" onClick={()=>{setModal(null);setGuestAuthEmail('');pendingApplicationJob.current=null}}><section className="dialog" role="dialog" aria-modal="true" aria-label={modal==='auth'?t.signin:t.publish} onClick={e=>e.stopPropagation()}><button className="close" autoFocus aria-label={t.close} onClick={()=>{setModal(null);setGuestAuthEmail('');pendingApplicationJob.current=null}}>×</button>{modal==='auth'?<form onSubmit={auth}><h2>{guestAuthEmail?(lang==='he'?'חשבון למעקב אחר ההגשה':'Account to track your application'):t.signin}</h2>{guestAuthEmail&&<p className="workflowNext">{lang==='he'?'המועמדות כבר התקבלה. כדי לצרף אותה לחשבון בהמשך, יש לפתוח את מייל האימות באותו דפדפן שבו הגשת.':'Your application has already been received. To add it to your account, open the confirmation email in the browser you applied from.'}</p>}{pendingApplicationJob.current&&<p className="workflowNext">{lang==='he'?'אחרי ההתחברות אפשר להמשיך בהגשה למשרה שבחרת.':'After signing in, you can continue applying for the job you selected.'}</p>}{!guestAuthEmail&&<label>{lang==='he'?'אני מצטרף/ת בתור':'I am joining as'}<select value={accountType} onChange={e=>setAccountType(e.target.value)}><option value="candidate">{lang==='he'?'מועמד/ת':'Candidate'}</option><option value="employer">{lang==='he'?'מעסיק':'Employer'}</option></select></label>}{authError&&<p role="alert">{authError}</p>}{accountType!=='candidate'&&<label>{lang==='he'?'שם מלא של איש הקשר — חובה בהרשמה עסקית':'Primary contact full name — required for business signup'}<input name="full_name" autoComplete="name" maxLength={160}/></label>}{accountType!=='candidate'&&<label>{lang==='he'?'טלפון איש קשר — חובה בהרשמה עסקית':'Primary contact phone — required for business signup'}<input type="tel" name="contact_phone" dir="ltr" maxLength={40}/><small>{lang==='he'?'לכניסה לחשבון קיים נדרשים רק דוא״ל וסיסמה.':'Existing accounts sign in with email and password only.'}</small></label>}<label>{t.email}<input name="email" type="email" dir="ltr" autoComplete="email" defaultValue={guestAuthEmail} readOnly={!!guestAuthEmail} required/></label><label>{t.password}<input name="password" type="password" minLength={8} autoComplete="current-password" required/></label><button className="recoveryLink" type="button" disabled={!db} onClick={()=>{setModal(null);setRecoveryOpen(true)}}>{lang==='he'?'שכחתי סיסמה':'Forgot password'}</button><button className="dark" disabled={!db||busy} value="login">{t.login}</button><button disabled={!db||busy} value="signup">{accountType==='candidate'?t.signup:lang==='he'?'יצירת חשבון לגיוס':'Create recruiting account'}</button></form>:org&&session&&<JobEditor key={org.id+':'+(editing?.id??'new')} org={org} userId={session.user.id} lang={lang} editing={editing} busy={busy} onSave={async job=>{
   const saved=await action(()=>editing?db!.from('jobs').update(job).eq('id',editing.id).eq('organization_id',org.id):db!.from('jobs').insert({...job,organization_id:org.id}),true);
   if(saved){setModal(null);setEditing(null)}
   return saved;
  }}/>}{message&&<p role="status">{message}</p>}</section></div>}</>;
}
