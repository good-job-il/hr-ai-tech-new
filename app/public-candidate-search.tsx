'use client';

import {type FormEvent, type ReactNode, useEffect, useId, useRef, useState} from 'react';
import {fields, roles} from '../lib/career-taxonomy.mjs';
import {catalog, cvSummarySuggestions, publicCvEmployerCode, publicResumeKeywordGroups} from '../lib/public-cv-search.mjs';
import {emptyResume, resumeSectionLimits, type AnonymousResume, type ResumeDocument} from '../lib/anonymous-resume';
import {regions} from '../lib/job-regions.mjs';
import {withoutNiqqud} from '../lib/hebrew-text.mjs';
import {db} from '../lib/supabase';
import {employerPoolPageSizes,employerPoolPeriods,savedEmployerPoolFilters,employmentScopes,previousEmployerKeyword} from '../lib/employer-pool-results.mjs';
import {authorizedEmployerSearch} from '../lib/authorized-employer-search';
import CandidateSavedFilters, {SaveCandidateSearchForm,type SavedSearchOwner} from './candidate-saved-filters';
import {candidateSearchStatuses,candidateStatusLabel,useCandidateStatusNames} from './candidate-search-status';
import {AnonymousCardActions} from './anonymous-card-actions';
import UiIcon from './ui-icon';
import {AnonymousResumeDialog, ResumeContents, sectionLabels} from './anonymous-resume';
import './public-candidate-search.css';

type PoolResultOptions = {period:number;size:number;sort:'default'|'recent'|'relevance'};
type PoolResultQuery = {company:string;city:string;jobTitle:string;createdAfter?:string;searchStatus?:string;employmentScope?:string};
type ResidencePage = {page:number;total:number;rows:OrganizationAnonymousProfile[];criteria:PoolResultQuery;options:PoolResultOptions};
const defaultPoolResults:PoolResultOptions = {period:0,size:20,sort:'default'};

type Language = 'he' | 'en';
type Summary = {role_code: string; region_code: string; experience_band: string};
type AnonymousProfile = {role_code:string | null; experience_band:keyof typeof bands | null;
  experience_codes:string[]; previous_role_codes:string[]; workplace_codes:string[]};
type LatestRole = {role_code:string;experience_codes:string[];workplace_codes:string[]};
type OrganizationAnonymousProfile = AnonymousProfile & {updated_month?:string;updated_in_source?:boolean;latest_role?:LatestRole} & {action_ref?:string|null;saved:boolean|null;can_review:boolean};
type RolePage = {rows:AnonymousProfile[]; total:number};
type PublicResult = Summary & {skill_codes: string[]; education_code: string | null; document_key: string | null};
type CandidateSummary = Summary & {
  previous_role_codes: string[]; skill_codes: string[]; employer_codes: string[]; education_code: string;
};
type CatalogEntry = {he: string; en: string};
const skills: Record<string, CatalogEntry> = catalog.skills;
const employers: Record<string, CatalogEntry> = catalog.employers;
const education: Record<string, CatalogEntry> = catalog.education;
const emptySummary: CandidateSummary = {
  role_code: '', region_code: '', experience_band: 'undisclosed',
  previous_role_codes: [], skill_codes: [], employer_codes: [], education_code: '',
};
const roleExamples = ['driver', 'accountant', 'customer-service', 'warehouse-manager']
  .map(id => roles.find(role => role.id === id))
  .filter(role => role !== undefined);
const bands = {
  undisclosed: {he: 'ללא ציון ניסיון', en: 'Do not show experience'},
  entry: {he: 'בתחילת הדרך', en: 'Early career'},
  'one-to-three': {he: '1–3 שנות ניסיון', en: '1–3 years of experience'},
  'four-to-six': {he: '4–6 שנות ניסיון', en: '4–6 years of experience'},
  'seven-plus': {he: '7 שנות ניסיון ומעלה', en: '7+ years of experience'},
} as const;


const experienceTypes: Record<string,Record<Language,string>> = {
  delivery:{he:'חלוקה והפצה',en:'Delivery and distribution'},
  truck:{he:'נהיגה ברכב כבד',en:'Heavy vehicle driving'},
  warehouse:{he:'עבודה במחסן וניהול מלאי',en:'Warehouse and inventory'},
  service:{he:'שירות לקוחות',en:'Customer service'},
  accounts:{he:'הנהלת חשבונות',en:'Bookkeeping'},
};

const workplaceTypes: Record<string,Record<Language,string>> = {
  transport:{he:'חברת תחבורה או הסעות',en:'Transport or shuttle company'},
  logistics:{he:'מחסן, מרכז לוגיסטי או מערך הפצה',en:'Warehouse, logistics center or distribution operation'},
  retail:{he:'רשת קמעונאית',en:'Retail chain'},
  manufacturing:{he:'מפעל תעשייתי',en:'Manufacturing plant'},
  healthcare:{he:'מוסד רפואי',en:'Healthcare facility'},
};

function ProfileDetailSection({title,values,empty}:{title:string;values:string[];empty:string}){
  return <section>
    <h4>{title}</h4>
    {values.length ? <ul>{values.map(value=><li key={value}>{value}</li>)}</ul> : <p>{empty}</p>}
  </section>;
}

function AnonymousPortrait({lang}:{lang:Language}){
  return <span className="employerAnonymousPortrait" role="img"
    aria-label={lang==='he'?'תמונת מועמד מוסתרת':'Candidate photo hidden'}>
    <span className="employerAnonymousSilhouette" aria-hidden="true"/>
    <span className="employerAnonymousLock" aria-hidden="true"><UiIcon name="lock" size={22}/></span>
  </span>;
}

function anonymousRoleLabel(code: string | null, lang: Language) {
  if (code === 'forklift-logistics') return lang === 'he' ? 'מלגזן/ית ועובד/ת לוגיסטיקה' : 'Forklift operator and logistics worker';
  return withoutNiqqud(roles.find(role => role.id === code)?.[lang] ?? '');
}

function profileSections(row:AnonymousProfile,lang:Language){
  const he=lang==='he';
  const experienceBand=row.experience_band && bands[row.experience_band]?.[lang];
  const experience=(row.experience_codes??[]).flatMap(code=>experienceTypes[code]?.[lang]??[]);
  const previous=(row.previous_role_codes??[]).flatMap(code=>{
    const name=anonymousRoleLabel(code,lang);
    return name ? [name] : [];
  });
  const workplaces=(row.workplace_codes??[]).flatMap(code=>workplaceTypes[code]?.[lang]??[]);
  return [
    {title:he?'ניסיון תעסוקתי':'Work experience',values:experienceBand?[experienceBand,...experience]:experience},
    {title:he?'תפקידים קודמים':'Previous roles',values:previous},
    {title:he?'סוגי מקומות עבודה':'Types of workplaces',values:workplaces},
  ];
}

function AnonymousProfileDetails({row,title,field,lang,heading=true}:{row:AnonymousProfile;title:string;field?:string;lang:Language;heading?:boolean}){
  const he=lang==='he';
  const empty=he?'אין מידע זמין להצגה':'No information available to display';
  const sections = profileSections(row,lang).filter(section=>heading||section.values.length>0);
  return <div className="anonymousResumeContents">
    {heading&&<h3>{title}</h3>}
    {heading&&field&&<p>{field}</p>}
    {sections.map(section=><ProfileDetailSection key={section.title} {...section} empty={empty}/>)}
    {!sections.length&&<p>{he?'אין פירוט מקצועי זמין להצגה לפרופיל הזה.':'Professional history is unavailable for this profile.'}</p>}
  </div>;
}

function EmployerResultCard({lang,title,kind,subtitle,rows,empty,action,profile,updatedMonth,updatedInSource,latestRole}:{
  lang:Language;title:string;kind?:string;subtitle?:string;
  rows?:{title:string;values:string[]}[];empty?:string;action?:ReactNode;profile?:AnonymousProfile;updatedMonth?:string;updatedInSource?:boolean;latestRole?:LatestRole;
}){
  const details=rows?.filter(row=>row.values.length>0);
  const he=lang==='he';
  const month=updatedMonth && /^\d{4}-\d{2}$/u.test(updatedMonth) ?
    new Intl.DateTimeFormat(he?'he-IL':'en',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(updatedMonth+'-01T00:00:00Z')) : null;
  const latestTitle=latestRole && anonymousRoleLabel(latestRole.role_code,lang);
  const latestDetails=latestRole ? [
    ...latestRole.experience_codes.flatMap(code=>experienceTypes[code]?.[lang]??[]),
    ...latestRole.workplace_codes.flatMap(code=>workplaceTypes[code]?.[lang]??[]),
  ] : [];
  return <li className="employerResultItem">
    <article className="employerResultCard">
      <div className="employerResultHeader">
        <AnonymousPortrait lang={lang}/>
        <div>
          {kind&&<span className="employerResultKind">{kind}</span>}
          {profile ? <AnonymousResumeDialog lang={lang} label={title} className="employerResultTitleButton"
            dialogTitle={lang==='he'?'פרופיל מקצועי אנונימי':'Anonymous professional profile'} headingTrigger>
            <AnonymousProfileDetails row={profile} title={title} lang={lang}/>
          </AnonymousResumeDialog> : <h3>{title}</h3>}
          {month&&<p className="candidateSourceMonth">
            {updatedInSource ? (he?'עודכן במקור':'Updated at source') : (he?'עודכן ב־HR AI':'Updated in HR AI')}{' '}
            <time dateTime={updatedMonth}>{month}</time>
          </p>}
          {subtitle&&<p>{subtitle}</p>}
        </div>
      </div>
      {details?.length ? <dl className="employerResultDetails">
        {details.map(row=><div key={row.title}>
          <dt>{row.title}</dt>
          <dd>{row.values.length===1 ? row.values[0] : <ul>{row.values.map(value=><li key={value}>{value}</li>)}</ul>}</dd>
        </div>)}
      </dl> : empty&&<p className="employerResultEmpty">{empty}</p>}
      {latestTitle&&(latestDetails.length ? <details className="employerLatestRole">
        <summary>{he?'פירוט התפקיד האחרון':'Most recent role details'} · {latestTitle}</summary>
        <ul>{latestDetails.map(value=><li key={value}>{value}</li>)}</ul>
      </details> : <p className="employerLatestRole">{he?'התפקיד האחרון':'Most recent role'} · {latestTitle}</p>)}
      {action&&<div className="employerResultActions">{action}</div>}
    </article>
  </li>;
}

function CatalogSelect({label, empty, options, value, onChange, lang, name}: {
  label: string; empty: string; options: Record<string, CatalogEntry>; value: string;
  onChange: (value: string) => void; lang: Language; name?:string;
}) {
  return <label className="publicCandidateField">{label}
    <select name={name} value={value} onChange={event => onChange(event.target.value)}>
      <option value="">{empty}</option>
      {Object.entries(options).sort(([,a], [,b]) => a[lang].localeCompare(b[lang], lang)).map(([code, item]) =>
        <option value={code} key={code}>{withoutNiqqud(item[lang])}</option>
      )}
    </select>
  </label>;
}

function PublishedOptions({label, options, values, limit, onChange, lang}: {
  label: string; options: Record<string, CatalogEntry>; values: string[]; limit: number;
  onChange: (values: string[]) => void; lang: Language;
}) {
  return <div className="publicCvChoice">
    {values.length < limit && <CatalogSelect label={label} empty={lang === 'he' ? 'הוספה' : 'Add'}
      options={Object.fromEntries(Object.entries(options).filter(([code]) => !values.includes(code)))}
      value="" onChange={code => { if (code) onChange([...values, code]); }} lang={lang}/>}
    {values.length === limit && <strong>{label}</strong>}
    <div className="publicCvChips">{values.filter(code => options[code]).map(code => (
      <button key={code} type="button" onClick={() => onChange(values.filter(value => value !== code))}
        aria-label={lang === 'he' ? 'הסרה: ' + options[code][lang] : 'Remove ' + options[code][lang]}>
        {withoutNiqqud(options[code][lang])} <span aria-hidden="true">×</span>
      </button>
    ))}</div>
  </div>;
}

const previousRoles = Object.fromEntries(roles.map(role => [role.id, role]));

function PublicResumeButton({lang, documentKey}: {lang: Language; documentKey: string}) {
  const [result, setResult] = useState<AnonymousResume | null>(null);
  const [loading, setLoading] = useState(false);
  const readSequence = useRef(0);
  const he = lang === 'he';
  async function open() {
    const sequence = ++readSequence.current;
    setResult(null);
    setLoading(true);
    try {
      const {data,error} = await db!.rpc('read_public_anonymous_resume',{public_key:documentKey});
      if (sequence === readSequence.current && !error) setResult(data);
    } catch {
      // Leave the dialog on its unavailable state when the request fails.
    } finally {
      if (sequence === readSequence.current) setLoading(false);
    }
  }
  return <AnonymousResumeDialog lang={lang} label={he ? 'לקורות החיים המלאים' : 'View full resume'} onOpen={() => void open()}>
    {result ? <ResumeContents value={result} lang={lang}/> : <p role="status">{loading
      ? (he ? 'טוענים קורות חיים…' : 'Loading resume…')
      : (he ? 'קורות החיים אינם זמינים כרגע.' : 'This resume is currently unavailable.')}</p>}
  </AnonymousResumeDialog>;
}

function RoleAndRegion({lang, value, onChange}: {
  lang: Language; value: Summary; onChange: (summary: Summary) => void;
}) {
  const he = lang === 'he';
  return <>
    <label>
      {he ? 'תפקיד' : 'Role'}
      <select required value={value.role_code} onChange={event => onChange({...value, role_code: event.target.value})}>
        <option value="">{he ? 'בחרו תפקיד' : 'Choose a role'}</option>
        {fields.map(field => (
          <optgroup key={field.id} label={withoutNiqqud(field[lang])}>
            {roles.filter(role => role.field === field.id).map(role => (
              <option key={role.id} value={role.id}>{withoutNiqqud(role[lang])}</option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
    <label>
      {he ? 'אזור עבודה' : 'Work region'}
      <select required value={value.region_code} onChange={event => onChange({...value, region_code: event.target.value})}>
        <option value="">{he ? 'בחרו אזור' : 'Choose a region'}</option>
        {regions.map(region => <option key={region.key} value={region.key}>{region[lang]}</option>)}
      </select>
    </label>
  </>;
}

export function PublicCandidateSearch({lang, organizationSearch = false, residenceSearch = false, afterFilters, onCandidateTools, standalone=false, savedSearchOwner}: {
  lang: Language; organizationSearch?: boolean; residenceSearch?: boolean; afterFilters?: ReactNode;
  onCandidateTools?: (section: 'pool' | 'saved') => void;
  standalone?: boolean;
  savedSearchOwner?: SavedSearchOwner;
}) {
  const he = lang === 'he';
  const filtersId = useId();
  const [residenceCity, setResidenceCity] = useState('');
  const [residencePage, setResidencePage] = useState<ResidencePage | null>(null);
  const [residenceStatus, setResidenceStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const residenceVersion = useRef(0);
  const [poolResultOptions,setPoolResultOptions] = useState(defaultPoolResults);
  const [savedRevision,setSavedRevision] = useState(0);
  const [savedListRequest,setSavedListRequest] = useState(0);
  const [saveSearchOpen,setSaveSearchOpen] = useState(false);
  const [saveSearchNotice,setSaveSearchNotice] = useState(false);
  const saveSearchDialog = useRef<HTMLDialogElement>(null);
  const saveSearchTitle = useId();
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState('');
  const [experience, setExperience] = useState('');
  const [skill, setSkill] = useState('');
  const [employer, setEmployer] = useState('');
  const [poolEmployer, setPoolEmployer] = useState('');
  const [poolStatus,setPoolStatus] = useState('');
  const [employmentScope,setEmploymentScope] = useState('');
  const {names:statusNames} = useCandidateStatusNames(residenceSearch?savedSearchOwner?.org:undefined,lang);
  const statusLabel = (value:string)=>withoutNiqqud(candidateStatusLabel(value,lang,statusNames));
  const [educationCode, setEducationCode] = useState('');
  const [matchMode, setMatchMode] = useState<'all' | 'any'>('all');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [results, setResults] = useState<{
    rows: PublicResult[]; hasMore: boolean; page: number; grouped: boolean;
    roleMatches: RolePage | null; rolePage: number; roleSearchError: boolean;
  } | null>(null);
  const rows = results?.rows ?? null;
  const pageHeading = useRef<HTMLParagraphElement>(null);
  const rolePageHeading = useRef<HTMLHeadingElement>(null);
  const number = new Intl.NumberFormat(he ? 'he-IL' : 'en');
  const searchVersion = useRef(0);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error' | 'missing' | 'incompatible'>('idle');
  const [publishedOnly, setPublishedOnly] = useState(false);
  const [detailed, setDetailed] = useState(standalone);
  const filterCount = [region, experience, skill, employer, educationCode, residenceCity.trim(), poolEmployer.trim(),poolStatus,employmentScope].filter(Boolean).length + Number(matchMode !== 'all');
  const privatePool = residenceSearch && !publishedOnly;
  const poolFilterActive = privatePool && Boolean(residenceCity.trim() || poolEmployer.trim() || poolStatus || employmentScope);
  const busy = status === 'loading' || residenceStatus === 'loading';
  const activeFilters = [
    {key:'region',label:regions.find(option => option.key === region)?.[lang],remove:() => setRegion('')},
    {key:'city',label:residenceCity.trim(),remove:() => setResidenceCity('')},
    {key:'experience',label:bands[experience as keyof typeof bands]?.[lang],remove:() => setExperience('')},
    {key:'skill',label:skills[skill]?.[lang],remove:() => setSkill('')},
    {key:'employer',label:employers[employer]?.[lang],remove:() => setEmployer('')},
    {key:'pool-employer',label:poolEmployer.trim(),remove:() => setPoolEmployer('')},
    {key:'search-status',label:poolStatus && statusLabel(poolStatus),remove:()=>setPoolStatus('')},
    {key:'employment-scope',label:employmentScopes[employmentScope as keyof typeof employmentScopes]?.[lang],remove:()=>setEmploymentScope('')},
    {key:'education',label:education[educationCode]?.[lang],remove:() => setEducationCode('')},
    {key:'mode',label:matchMode === 'any' ? (he ? 'לפחות מילה אחת' : 'Any word') : undefined,remove:() => setMatchMode('all')},
  ].filter(filter => filter.label);

  function clearResults() {
    ++searchVersion.current;
    setResults(null);
    setStatus('idle');
  }

  function clearResidenceResults() {
    ++residenceVersion.current;
    setResidencePage(null);
    setSaveSearchNotice(false);
    setResidenceStatus('idle');
  }

  function optionsForRole(role:string) {
    return !role && poolResultOptions.sort==='relevance' ? {...poolResultOptions,sort:'default' as const} : poolResultOptions;
  }

  async function loadOrganizationPage(criteria:PoolResultQuery, options:PoolResultOptions, page=1) {
    const version = ++residenceVersion.current;
    setResidenceStatus('loading');
    const data = await authorizedEmployerSearch({...criteria,...options,page}).catch(()=>null);
    if (version !== residenceVersion.current) return;
    if (!Array.isArray(data?.rows) || !Number.isSafeInteger(data.total)) {
      setResidenceStatus('error');
      return;
    }
    setPoolResultOptions(options);
    setResidencePage({page,rows:data.rows,total:data.total,criteria,options});
    setResidenceStatus('idle');
  }

  function searchOrganizationFilters(role = query) {
    const city = residenceCity.trim();
    const company = poolEmployer.trim();
    if (!privatePool || !db || (!city && !company && !poolStatus && !employmentScope)) return;
    clearResults();
    clearResidenceResults();
    if ((city && city.length < 2) || (company && company.length < 2)) {
      setStatus('missing');
      return;
    }
    if (region || experience || skill || employer || educationCode || matchMode !== 'all') {
      setStatus('incompatible');
      return;
    }
    const jobTitle = role.trim();
    void loadOrganizationPage({company,city,jobTitle,searchStatus:poolStatus,employmentScope},optionsForRole(jobTitle));
  }

  async function search(value: string, page = 1, fromPagination = false, rolePage = results?.rolePage ?? 1) {
    if (!fromPagination) clearResidenceResults();
    const version = ++searchVersion.current;
    const typedEmployer = employer ? '' : publicCvEmployerCode(value);
    const employerCode = employer || typedEmployer;
    const groups = typedEmployer ? [] : publicResumeKeywordGroups(value);
    if (!fromPagination) {
      rolePage = 1;
      setResults(null);
    }
    if (!groups.length && !region && !experience && !skill && !employerCode && !educationCode) {
      setStatus('missing');
      return;
    }
    setStatus('loading');
    if (!db) { setStatus('error'); return; }
    const roleCodes = organizationSearch && !publishedOnly && !region && !experience && !skill && !employerCode && !educationCode
      ? [...new Set(groups.flatMap(group => group.codes).filter(code => code.startsWith('role:')))]
          .filter(code => matchMode === 'any' || groups.every(group => group.codes.includes(code)))
          .map(code => code.slice(5)).slice(0, 24)
      : [];
    if (!fromPagination && standalone && privatePool && matchMode==='all') {
      const jobTitle = roleCodes.length ? groups.map(group=>group.word==='נהגים'?'נהג':group.word).join(' ') : '';
      const company = !jobTitle && !region && !experience && !skill && !employer && !educationCode
        ? previousEmployerKeyword(value) : '';
      if (jobTitle || company) void loadOrganizationPage({city:'',company,jobTitle},optionsForRole(jobTitle));
    }
    const unavailableRolePage = {page:{rows:[],total:0},error:true};
    const roleSearch = roleCodes.length ? db!.rpc('organization_anonymous_role_page', {role_codes:roleCodes,page_number:rolePage})
      .then(({data,error}) => error || !Array.isArray(data?.rows) || !Number.isSafeInteger(data.total)
        ? unavailableRolePage : {page:data as RolePage,error:false}, () => unavailableRolePage) : null;
    try {
      const {data, error} = await db!.rpc('find_public_anonymous_resume_page', {
        keyword_groups: groups, match_mode: matchMode,
        region_code: region || null, experience_band: experience || null,
        skill_code: skill || null, employer_code: employerCode || null, education_code: educationCode || null,
        page_number: page,
      });
      const roleResponse = await roleSearch;
      if (version !== searchVersion.current) return;
      if (error || !Array.isArray(data?.rows) || typeof data.has_more !== 'boolean') throw new Error('Search failed');
      setResults({rows:data.rows, hasMore:data.has_more, page, grouped:!!employerCode,
        roleMatches:roleResponse?.page ?? null, rolePage, roleSearchError:roleResponse?.error ?? false});
      setStatus('idle');
      if (fromPagination) requestAnimationFrame(() => (rolePage !== results?.rolePage ? rolePageHeading : pageHeading).current?.focus());
    } catch {
      if (version === searchVersion.current) setStatus('error');
    }
  }

  function resetFilters() {
    setRegion('');
    setExperience('');
    setSkill('');
    setEmployer('');
    setEducationCode('');
    setMatchMode('all');
    setResidenceCity('');
    setPoolEmployer('');
    setPoolStatus('');
    setEmploymentScope('');
    setPoolResultOptions(defaultPoolResults);
    clearResidenceResults();
    clearResults();
  }

  function selectSearch(published: boolean) {
    setPublishedOnly(published);
    if (published !== publishedOnly) {
      setEmployer('');
      setPoolEmployer('');
      setPoolStatus('');
      setEmploymentScope('');
      if (published) setResidenceCity('');
    }
    clearResidenceResults();
    clearResults();
  }

  function showFilter(field?: string) {
    setFiltersOpen(true);
    if (field) requestAnimationFrame(() => document.getElementById(filtersId)?.querySelector<HTMLElement>(field)?.focus());
  }
  const filtersButton = <button type="button" className="outlineButton publicCandidateFilterButton"
    aria-controls={filtersId} aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
    <UiIcon name="settings" size={18}/>{he ? 'מסננים' : 'Filters'}{filterCount > 0 && <span>{filterCount}</span>}
  </button>;
  const profileRows = results?.roleMatches?.rows ?? [];
  const organizationPageSize = residencePage?.options.size ?? defaultPoolResults.size;
  function updatePoolResults(patch:Partial<PoolResultOptions>) {
    if (residencePage) void loadOrganizationPage(residencePage.criteria,{...residencePage.options,...patch});
  }
  function openSavedEmployerSearch(filters:Record<string,string>) {
    const jobTitle = filters.job_title ?? '';
    const city = filters.city ?? '';
    const company = filters.company ?? '';
    const savedPeriod = Number(filters.source_rolling_days);
    const savedSize = Number(filters.page_size);
    const sort = filters.sort_by==='source_updated_at' ? 'recent' :
      filters.sort_by==='relevance' && jobTitle ? 'relevance' : 'default';
    setPublishedOnly(false);
    setQuery(jobTitle);
    setResidenceCity(city);
    setPoolEmployer(company);
    setPoolStatus(filters.status??'');
    setEmploymentScope(filters.desired_employment_scope??'');
    setRegion('');
    setExperience('');
    setSkill('');
    setEmployer('');
    setEducationCode('');
    setMatchMode('all');
    setFiltersOpen(Boolean(city || company || filters.status || filters.desired_employment_scope));
    clearResults();
    clearResidenceResults();
    void loadOrganizationPage({jobTitle,city,company,createdAfter:filters.created_after,searchStatus:filters.status,employmentScope:filters.desired_employment_scope},{
      period:employerPoolPeriods.includes(savedPeriod) ? savedPeriod : 0,
      size:employerPoolPageSizes.includes(savedSize) ? savedSize : 20,
      sort,
    });
  }

  const canManageOrganizationSearch = residenceSearch && standalone && savedSearchOwner;
  const canSaveOrganizationSearch = !publishedOnly && canManageOrganizationSearch;
  const currentSavedFilters = residencePage && savedEmployerPoolFilters(residencePage.criteria,residencePage.options);
  const hasOrganizationCards = Boolean(residencePage?.rows.length);
  const hasSearchCards = results && !results.grouped && (results.rows.length > 0 || profileRows.length > 0);
  const viewPicker = hasOrganizationCards || hasSearchCards ?
    <label className="publicCandidateField employerViewPicker">
      {he ? 'תצוגה' : 'View'}
      <select value={detailed ? 'detailed' : 'compact'} onChange={event => setDetailed(event.target.value === 'detailed')}>
        <option value="compact">{he ? 'קומפקטית' : 'Compact'}</option>
        <option value="detailed">{he ? 'מפורטת' : 'Detailed'}</option>
      </select>
    </label> : null;
  return <section id="employer-resume-search" className={'publicCandidateSearch employerSearchWorkspace'+(standalone?' employerSearchStandalone':'')} aria-label={he ? 'חיפוש מועמדים' : 'Find candidates'}>
    {standalone ? <h1>{he?'חיפוש מועמדים':'Candidate search'}</h1> : <div className="publicCandidateSearchHeading">
      <span aria-hidden="true"><UiIcon name="search" size={22}/></span>
      <div><h2>{he ? 'חיפוש בקורות חיים' : 'Search candidate resumes'}</h2>
        <p>{he ? 'קורות חיים אנונימיים מלאים שעברו בדיקה לפני הפרסום.' :
          'Full anonymous resumes reviewed before publication.'}</p></div>
    </div>}
    {onCandidateTools && <nav className="employerSearchTabs" aria-label={he ? 'סוגי חיפוש וכלי גיוס' : 'Search modes and recruiting tools'}>
      <button type="button" aria-pressed={!publishedOnly} onClick={() => selectSearch(false)}>{he ? 'חיפוש במאגר' : 'Search the pool'}</button>
      <button type="button" aria-pressed={publishedOnly} onClick={() => selectSearch(true)}>{he ? 'קורות חיים שפורסמו' : 'Published resumes'}</button>
      <button type="button" onClick={() => onCandidateTools('saved')}>{he ? 'מועדפים בארגון' : 'Organization favorites'}</button>
      <button type="button" aria-controls={canManageOrganizationSearch?'employer-saved-searches':undefined}
        onClick={() => canManageOrganizationSearch ? setSavedListRequest(value=>value+1) : onCandidateTools('pool')}>
        {he ? 'חיפושים שמורים בארגון' : 'Organization saved searches'}
      </button>
    </nav>}
    <form role="search" aria-label={he ? 'חיפוש קורות חיים אנונימיים' : 'Search anonymous resumes'} onSubmit={event => {
      event.preventDefault();
      if (poolFilterActive) searchOrganizationFilters();
      else void search(query);
    }}>
      <fieldset disabled={busy}>
        <div className="publicCandidateSearchRow">
          <label className="publicCandidateField">
            {he ? 'תפקיד או מילות מפתח' : 'Role or keywords'}
            <input type="search" dir={he ? 'rtl' : 'ltr'} maxLength={120}
              placeholder={privatePool ? (he ? 'תפקיד, מילת מפתח או שם מעסיק קודם' : 'Role, keyword or previous employer') : (he ? 'למשל, ניתוח נתונים, Excel' : 'e.g. Data analysis, Excel')}
              value={query} onChange={event => { setQuery(event.target.value); clearResults(); clearResidenceResults(); }}/>
          </label>
          {!standalone&&filtersButton}
          <button className="gradientButton publicCandidateSubmit"><UiIcon name="search" size={18}/>{he ? 'חיפוש' : 'Search'}</button>
        </div>
        {standalone&&<div className="employerQuickFilters" aria-label={he?'מסננים מהירים':'Quick filters'}>
          <button type="button" className="outlineButton" onClick={()=>showFilter('[name="resume-region"]')}>{he?'אזור עבודה':'Work region'}</button>
          {residenceSearch&&!publishedOnly&&<button type="button" className="outlineButton" onClick={()=>showFilter('[name="resume-city"]')}>{he?'עיר מגורים':'City of residence'}</button>}
          <button type="button" className="outlineButton" onClick={()=>showFilter('[name="resume-experience"]')}>{he?'ניסיון':'Experience'}</button>
          <button type="button" className="outlineButton" onClick={()=>showFilter('[name="resume-skill"]')}>{he?'כישורים':'Skills'}</button>
          <button type="button" className="outlineButton" onClick={()=>showFilter('[name="resume-employer"]')}>{he?'מעסיק קודם':'Previous employer'}</button>
          {privatePool&&<>
            <button type="button" className="outlineButton" onClick={()=>showFilter('[name="resume-status"]')}>{he?'סטטוס חיפוש':'Job search status'}</button>
            <button type="button" className="outlineButton" onClick={()=>showFilter('[name="resume-employment"]')}>{he?'היקף משרה':'Employment scope'}</button>
          </>}
          {filtersButton}
        </div>}
        {activeFilters.length > 0 && <div className="publicCvChips" aria-label={he ? 'מסננים פעילים' : 'Active filters'}>
          {activeFilters.map(({key,label,remove}) => <button type="button" key={key} onClick={() => {
            remove(); clearResults(); clearResidenceResults();
          }} aria-label={he ? 'הסרת מסנן: ' + label : 'Remove filter: ' + label}>{label} <span aria-hidden="true">×</span></button>)}
        </div>}
        <div id={filtersId} className="publicCandidateFilterPanel" hidden={!filtersOpen}>
          <label className="publicCandidateField">
            {he ? 'אזור עבודה' : 'Work region'}
            <select name="resume-region" value={region} onChange={event => { setRegion(event.target.value); clearResults(); clearResidenceResults(); }}>
              <option value="">{he ? 'כל האזורים' : 'All regions'}</option>
              {regions.map(option => <option key={option.key} value={option.key}>{option[lang]}</option>)}
            </select>
          </label>
          {residenceSearch && !publishedOnly && <label className="publicCandidateField">
            {he ? 'עיר מגורים' : 'City of residence'}
            <input type="search" name="resume-city" minLength={2} maxLength={100}
              value={residenceCity} onChange={event => {
                setResidenceCity(event.target.value);
                clearResults();
                clearResidenceResults();
              }}/>
          </label>}
          <CatalogSelect label={he ? 'כישור מקצועי' : 'Skill'} empty={he ? 'כל הכישורים' : 'Any skill'}
            options={skills} value={skill} onChange={value => {setSkill(value); clearResults(); clearResidenceResults();}} lang={lang} name="resume-skill"/>
          {privatePool ? <label className="publicCandidateField">
            {he ? 'מעסיק קודם' : 'Previous employer'}
            <input type="search" name="resume-employer" minLength={2} maxLength={120}
              value={poolEmployer} onChange={event => {
                setPoolEmployer(event.target.value);
                clearResults();
                clearResidenceResults();
              }}/>
          </label> : <CatalogSelect label={he ? 'מעסיק קודם' : 'Previous employer'} empty={he ? 'כל המעסיקים' : 'Any employer'}
            options={employers} value={employer} onChange={value => {setEmployer(value); clearResults();}} lang={lang} name="resume-employer"/>}
          {privatePool&&<>
            <label className="publicCandidateField">{he?'סטטוס חיפוש עבודה':'Job search status'}
              <select name="resume-status" value={poolStatus} onChange={event=>{setPoolStatus(event.target.value);clearResults();clearResidenceResults();}}>
                <option value="">{he?'כל המצבים':'Any status'}</option>
                {Object.keys(candidateSearchStatuses).map(code=><option key={code} value={code}>{statusLabel(code)}</option>)}
              </select>
            </label>
            <label className="publicCandidateField">{he?'היקף משרה רצוי':'Preferred employment scope'}
              <select name="resume-employment" value={employmentScope} onChange={event=>{setEmploymentScope(event.target.value);clearResults();clearResidenceResults();}}>
                <option value="">{he?'כל ההיקפים':'Any scope'}</option>
                {Object.entries(employmentScopes).map(([code,label])=><option key={code} value={code}>{label[lang]}</option>)}
              </select>
            </label>
          </>}
          <CatalogSelect label={he ? 'השכלה' : 'Education'} empty={he ? 'כל רמות ההשכלה' : 'Any education level'}
            options={education} value={educationCode} onChange={value => {setEducationCode(value); clearResults(); clearResidenceResults();}} lang={lang}/>
          {employer && <p className="publicCandidateFilterNote">{he ?
            'סינון לפי מעסיק קודם מציג קבוצות של שלושה מועמדים תואמים לפחות. כדי לפתוח קורות חיים, חפשו בלי מסנן המעסיק.' :
            'Previous employer filtering shows groups of at least three matching candidates. Search without this filter to open a resume.'}</p>}
          <label className="publicCandidateField">
            {he ? 'טווח ניסיון' : 'Experience range'}
            <select name="resume-experience" value={experience} onChange={event => { setExperience(event.target.value); clearResults(); clearResidenceResults(); }}>
              <option value="">{he ? 'כל טווחי הניסיון' : 'Any experience'}</option>
              {Object.entries(bands).filter(([key]) => key !== 'undisclosed').map(([key,label]) =>
                <option key={key} value={key}>{label[lang]}</option>)}
            </select>
          </label>
          <label className="publicCandidateField">
            {he ? 'התאמת מילים' : 'Keyword matching'}
            <select value={matchMode} onChange={event => { setMatchMode(event.target.value === 'any' ? 'any' : 'all'); clearResults(); clearResidenceResults(); }}>
              <option value="all">{he ? 'כל המילים' : 'All words'}</option>
              <option value="any">{he ? 'לפחות מילה אחת' : 'Any word'}</option>
            </select>
          </label>
          {(filterCount > 0 || residenceCity) && <button type="button" className="publicCandidateReset" onClick={resetFilters}>
            {he ? 'ניקוי מסננים' : 'Clear filters'}
          </button>}
        </div>
      </fieldset>
    </form>
    <div className="publicCandidateExamples">
      <span>{he ? 'חיפושים לדוגמה' : 'Try a role'}</span>
      {roleExamples.map(role => <button type="button" key={role.id} disabled={busy} onClick={() => {
        const label = withoutNiqqud(role[lang]);
        setQuery(label);
        if (poolFilterActive) searchOrganizationFilters(label);
        else void search(label);
      }}>{withoutNiqqud(role[lang])}</button>)}
    </div>
    {afterFilters}
    {canManageOrganizationSearch&&<CandidateSavedFilters {...savedSearchOwner} lang={lang}
      refreshKey={savedRevision} openRequest={savedListRequest} employer onApply={openSavedEmployerSearch}/>}
    {!standalone&&!hasOrganizationCards&&viewPicker&&<div className="employerResultsControls">{viewPicker}</div>}
    {residenceSearch && residenceStatus !== 'idle' && <p role="status">
      {residenceStatus === 'loading'
        ? (he ? 'מחפשים במאגר הארגון…' : 'Searching the organization pool…')
        : (he ? 'לא ניתן לטעון תוצאות ממאגר הארגון כרגע.' : 'Organization pool results are temporarily unavailable.')}
    </p>}
    {residenceSearch && residencePage && <section className="publicRoleMatches" aria-live="polite">
      <h3>{he ? 'תוצאות אנונימיות ממאגר הארגון' : 'Anonymous results from the organization pool'}</h3>
      <p>{[residencePage.criteria.jobTitle,residencePage.criteria.city,residencePage.criteria.company].filter(Boolean).join(" · ")}</p>
      <div className="anonymousRoleResultBar">
        <strong>{number.format(residencePage.total)} {he
          ? (residencePage.total === 1 ? 'תוצאה' : 'תוצאות')
          : (residencePage.total === 1 ? 'result' : 'results')}</strong>
        {residencePage.total > organizationPageSize && residencePage.rows.length > 0 && <span>
          {number.format((residencePage.page - 1) * organizationPageSize + 1)}–{number.format((residencePage.page - 1) * organizationPageSize + residencePage.rows.length)}
        </span>}
        <fieldset className="organizationResultsControls" disabled={residenceStatus==='loading'}
          aria-label={he?'אפשרויות תוצאות מהמאגר הארגוני':'Organization pool result options'}>
          <label className="publicCandidateField">{he?'תקופת עדכון במקור':'Updated at source'}
            <select value={residencePage.options.period} onChange={event=>updatePoolResults({period:Number(event.target.value)})}>
              {employerPoolPeriods.map(days=><option key={days} value={days}>{he
                ? (days ? (days===7?'7 ימים אחרונים':'30 ימים אחרונים') : 'כל התקופות')
                : (days ? 'Last '+days+' days' : 'All time')}</option>)}
            </select>
          </label>
          <label className="publicCandidateField">{he?'מיון':'Sort'}
            <select value={residencePage.options.sort} onChange={event=>updatePoolResults({sort:event.target.value as PoolResultOptions['sort']})}>
              <option value="default">{he?'סדר ברירת מחדל':'Default order'}</option>
              <option value="recent">{he?'לפי עדכון אחרון במקור':'Most recently updated at source'}</option>
              <option value="relevance" disabled={!residencePage.criteria.jobTitle}>{he?'לפי התאמה לתפקיד':'Role relevance'}</option>
            </select>
          </label>
          <label className="publicCandidateField">{he?'תוצאות לעמוד':'Results per page'}
            <select value={organizationPageSize} onChange={event=>updatePoolResults({size:Number(event.target.value)})}>
              {employerPoolPageSizes.map(size=><option key={size}>{size}</option>)}
            </select>
          </label>
          {viewPicker}
          {canSaveOrganizationSearch&&currentSavedFilters&&<button type="button" className="outlineButton employerSaveSearchButton"
            aria-haspopup="dialog" onClick={()=>{
              setSaveSearchNotice(false);
              setSaveSearchOpen(true);
              saveSearchDialog.current?.showModal();
            }}>{he?'שמירת חיפוש':'Save search'}</button>}
        </fieldset>
      </div>
      {canSaveOrganizationSearch&&currentSavedFilters&&<dialog ref={saveSearchDialog} className="anonymousResumeDialog"
        aria-labelledby={saveSearchTitle} dir={he?'rtl':'ltr'} onClose={()=>setSaveSearchOpen(false)}>
        <div className="anonymousResumeDialogHeader"><h2 id={saveSearchTitle}>{he?'שמירת החיפוש הנוכחי':'Save this search'}</h2>
          <button type="button" onClick={()=>saveSearchDialog.current?.close()}>{he?'סגירה':'Close'}</button></div>
        {saveSearchOpen&&<div className="employerSaveSearchForm">
          <SaveCandidateSearchForm owner={savedSearchOwner} lang={lang} filters={currentSavedFilters} employer onSaved={()=>{
            saveSearchDialog.current?.close();
            setSavedRevision(value=>value+1);
            setSaveSearchNotice(true);
          }}/>
        </div>}
      </dialog>}
      {saveSearchNotice&&<p role="status">{he?'החיפוש נשמר ברשימה האישית שלך.':'Search saved to your personal list.'}</p>}
      {residencePage.criteria.createdAfter&&<p role="status">{he?'מוצגות התאמות שנוספו מאז הבדיקה האחרונה.':'Showing matches added since the last check.'}</p>}
      {residencePage.rows.length > 0 ? <ul className="publicCandidateResults">
        {residencePage.rows.map((row,index) => {
          const position = (residencePage.page - 1) * organizationPageSize + index + 1;
          const kind = he ? 'פרופיל אנונימי' : 'Anonymous profile';
          const role = anonymousRoleLabel(row.role_code,lang);
          const sections = profileSections(row,lang);
          const hasDetails = sections.some(section => section.values.length > 0);
          const compactSummary = sections.flatMap(section => section.values).find(value => value !== role);
          return <EmployerResultCard key={position} lang={lang}
            title={role || kind} kind={role ? kind : undefined}
            profile={hasDetails ? row : undefined}
            updatedMonth={row.updated_month} updatedInSource={row.updated_in_source} latestRole={row.latest_role}
            action={row.action_ref && <AnonymousCardActions key={row.action_ref} lang={lang} reference={row.action_ref}
              title={role || kind} saved={row.saved} canReview={row.can_review}/>}
            subtitle={!detailed ? compactSummary : undefined}
            rows={detailed ? sections : undefined}
            empty={!hasDetails ? (he ? 'אין פירוט מקצועי זמין להצגה לפרופיל הזה.' : 'Professional history is unavailable for this profile.') : undefined}/>;
        })}
      </ul> : <p>{he ? 'לא נמצאו מועמדים שמתאימים לחיפוש.' : 'No candidates match your search.'}</p>}
      {residencePage.total > organizationPageSize && <nav className="publicCandidatePagination"
        aria-label={he ? 'עמודי תוצאות ממאגר הארגון' : 'Organization search result pages'}>
        <button type="button" className="outlineButton" disabled={residenceStatus === 'loading' || residencePage.page === 1}
          onClick={() => void loadOrganizationPage(residencePage.criteria,residencePage.options,residencePage.page - 1)}>{he ? 'לעמוד הקודם' : 'Previous page'}</button>
        <span>{he ? 'עמוד' : 'Page'} {number.format(residencePage.page)} / {number.format(Math.ceil(residencePage.total / organizationPageSize))}</span>
        <button type="button" className="outlineButton"
          disabled={residenceStatus === 'loading' || residencePage.page * organizationPageSize >= residencePage.total}
          onClick={() => void loadOrganizationPage(residencePage.criteria,residencePage.options,residencePage.page + 1)}>{he ? 'לעמוד הבא' : 'Next page'}</button>
      </nav>}
    </section>}
    <div aria-live="polite" aria-busy={status === 'loading'}>
      {status === 'loading' && <p>{he ? 'מחפשים קורות חיים…' : 'Finding resumes…'}</p>}
      {status === 'error' && <p role="alert">{he ? 'החיפוש אינו זמין כרגע. אפשר לנסות שוב.' : 'Search is temporarily unavailable. Please try again.'}</p>}
      {status === 'missing' && <p role="status">{he ? 'הקלידו מילות חיפוש או בחרו מסנן.' : 'Enter a keyword or choose a filter.'}</p>}
      {status === 'incompatible' && <p role="alert">{he ? 'הסירו את מסנני קורות החיים שפורסמו כדי לחפש במאגר הארגון.' : 'Clear the published-resume filters to search the organization pool.'}</p>}
      {results?.roleMatches && <section className="publicRoleMatches" aria-label={he ? 'פרופילים אנונימיים' : 'Anonymous profiles'}>
        <h3 tabIndex={-1} ref={rolePageHeading}>{he ? 'פרופילים אנונימיים' : 'Anonymous profiles'}</h3>
        {results.roleSearchError ? <p role="status">{he ? 'לא ניתן לטעון את הפרופילים כרגע.' : 'Profiles are temporarily unavailable.'}</p> :
          results.roleMatches.total > 0 ? <>
            <div className="anonymousRoleResultBar">
              <strong>{number.format(results.roleMatches.total)} {he ? 'תוצאות' : 'results'}</strong>
              <span>{number.format((results.rolePage - 1) * 20 + 1)}–{number.format((results.rolePage - 1) * 20 + results.roleMatches.rows.length)} · {he ? '20 בעמוד' : '20 per page'}</span>
              {standalone&&!hasOrganizationCards&&profileRows.length>0&&viewPicker}
            </div>
            <ul className="publicCandidateResults">{results.roleMatches.rows.map((row,index) => {
              const role = roles.find(item => item.id === row.role_code);
              const field = role && fields.find(item => item.id === role.field);
              const title = role && withoutNiqqud(role[lang]);
              const experienceLabel = row.experience_band && bands[row.experience_band]?.[lang];
              const position = (results.rolePage-1)*20+index+1;
              if (!title) return null;
              const fieldLabel=field&&withoutNiqqud(field[lang]);
              const action=<AnonymousResumeDialog lang={lang} label={he ? 'צפייה בפרופיל אנונימי' : 'View anonymous profile'}>
                <AnonymousProfileDetails row={row} title={title} field={fieldLabel} lang={lang}/>
              </AnonymousResumeDialog>;
              if (standalone) return <EmployerResultCard key={position} lang={lang} title={title}
                kind={he?'פרופיל אנונימי':'Anonymous profile'}
                subtitle={detailed?fieldLabel:[fieldLabel,experienceLabel].filter(Boolean).join(' · ')}
                rows={detailed?profileSections(row,lang):undefined}
                empty={detailed?(he?'אין פירוט מקצועי זמין להצגה לפרופיל הזה.':'Professional history is unavailable for this profile.'):undefined}
                action={action}/>;
              return <li key={position} className="employerProfileCard">
                <div className="employerProfileHeading">
                  <span className="employerProfileIcon"><UiIcon name="person" size={21}/></span>
                  <div>
                    <h4>{title}</h4>
                    {fieldLabel && <p>{fieldLabel}</p>}
                    {experienceLabel && <p>{experienceLabel}</p>}
                  </div>
                </div>
                {action}
                {detailed && <div className="employerProfileExpanded">
                  <AnonymousProfileDetails row={row} title={title} lang={lang} heading={false}/>
                </div>}
              </li>;
            })}</ul>
            {results.roleMatches.total > 20 && <nav className="publicCandidatePagination" aria-label={he ? 'עמודי פרופילים אנונימיים' : 'Anonymous profile pages'}>
              <button type="button" className="outlineButton" disabled={status === 'loading' || results.rolePage === 1}
                onClick={() => void search(query, results.page, true, results.rolePage-1)}>{he ? 'לעמוד הקודם' : 'Previous page'}</button>
              <span>{he ? 'עמוד' : 'Page'} {number.format(results.rolePage)} / {number.format(Math.ceil(results.roleMatches.total/20))}</span>
              <button type="button" className="outlineButton" disabled={status === 'loading' || results.rolePage*20 >= results.roleMatches.total}
                onClick={() => void search(query, results.page, true, results.rolePage+1)}>{he ? 'לעמוד הבא' : 'Next page'}</button>
            </nav>}
          </> : <p>{he ? 'לא נמצאו פרופילים אנונימיים להצגה בתפקיד הזה.' : 'No anonymous profiles can be displayed for this role.'}</p>}
      </section>}
      {results?.grouped && !employer && <p className="publicCandidateFeedback">{he ?
        'חיפוש לפי חברה קודמת מציג קבוצות של שלושה מועמדים תואמים לפחות.' :
        'Previous employer search shows groups of at least three matching candidates.'}</p>}
      {results && rows?.length ? <div className="anonymousRoleResultBar">
        <p className="publicCandidateFeedback" tabIndex={-1} ref={pageHeading}>
          {results.grouped ? (he ? 'קבוצות שמוצגות' : 'Showing groups') : (he ? 'קורות חיים שמוצגים' : 'Showing resumes')}{' '}
          {number.format((results.page - 1) * 20 + 1)}–{number.format((results.page - 1) * 20 + rows.length)}
        </p>
        {standalone&&!hasOrganizationCards&&profileRows.length===0&&viewPicker}
      </div> : null}
      {rows && (rows.length ? <ul className="publicCandidateResults">
        {rows.map((row, index) => {
          const title = roles.find(role => role.id === row.role_code);
          const region = regions.find(region => region.key === row.region_code);
          const band = bands[row.experience_band as keyof typeof bands];
          if (!title || !region) return null;
          const roleLabel=withoutNiqqud(title[lang]);
          const experience=row.experience_band !== 'undisclosed' ? band?.[lang] : undefined;
          const educationLabel=row.education_code ? education[row.education_code]?.[lang] : undefined;
          if(standalone&&!results?.grouped) return <EmployerResultCard key={row.document_key??index}
            lang={lang} title={roleLabel} kind={he?'קורות חיים שפורסמו':'Published resume'}
            subtitle={[region[lang],detailed?undefined:experience].filter(Boolean).join(' · ')}
            rows={detailed?[
              {title:he?'ניסיון תעסוקתי':'Work experience',values:experience?[experience]:[]},
              {title:he?'כישורים':'Skills',values:row.skill_codes.flatMap(code=>skills[code]?.[lang]??[])},
              {title:he?'השכלה':'Education',values:educationLabel?[educationLabel]:[]},
            ]:undefined}
            action={row.document_key&&<PublicResumeButton lang={lang} documentKey={row.document_key}/>}/>;
          return <li key={row.document_key ?? index}>
            <div className="employerProfileHeading">
              <div>
                <h3>{roleLabel}</h3>
                <p>{[region[lang], experience].filter(Boolean).join(' · ')}</p>
                {educationLabel && <p>{educationLabel}</p>}
                {detailed && <div className="publicCvChips">{row.skill_codes.filter(code => skills[code]).map(code =>
                  <span key={code}>{skills[code][lang]}</span>
                )}</div>}
              </div>
            </div>
            {row.document_key && <PublicResumeButton lang={lang} documentKey={row.document_key}/>}
          </li>;
        })}
      </ul> : !results?.roleMatches?.total && !residencePage && residenceStatus!=='loading' && <div className="publicCandidateFeedback">
        <p>{he ? 'לא נמצאו קורות חיים שפורסמו לחיפוש הזה.' : 'No published resumes match this search.'}</p>
        <button type="button" className="outlineButton" onClick={() => setFiltersOpen(true)}>{he ? 'עריכת מסננים' : 'Edit filters'}</button>
        {filterCount > 0 && <button type="button" className="outlineButton" onClick={resetFilters}>{he ? 'ניקוי מסננים' : 'Clear filters'}</button>}
      </div>)}
      {results && (results.page > 1 || results.hasMore) && <nav className="publicCandidatePagination" aria-label={he ? 'עמודי תוצאות' : 'Search result pages'}>
        <button type="button" className="outlineButton" disabled={status === 'loading' || results.page === 1}
          onClick={() => void search(query, results.page - 1, true)}>{he ? 'לעמוד הקודם' : 'Previous page'}</button>
        <button type="button" className="outlineButton" disabled={status === 'loading' || !results.hasMore}
          onClick={() => void search(query, results.page + 1, true)}>{he ? 'לעמוד הבא' : 'Next page'}</button>
      </nav>}
    </div>
  </section>;
}

export function CandidatePublicSummaryPreference({lang}: {lang: Language}) {
  const he = lang === 'he';
  const [summary, setSummary] = useState(emptySummary);
  const [document, setDocument] = useState<ResumeDocument>(emptyResume);
  const [publication, setPublication] = useState<'pending'|'published'|'changes_requested'|'withdrawn'|null>(null);
  const [status, setStatus] = useState<'loading' | 'unavailable' | 'ready' | 'saving' | 'saved' | 'error'>('loading');
  const [fileStatus, setFileStatus] = useState<'idle' | 'reading' | 'review' | 'empty' | 'error'>('idle');
  const [message, setMessage] = useState<'identifiers'|'missing'|'removed'|null>(null);
  const parseRequest = useRef<AbortController | null>(null);

  useEffect(() => () => parseRequest.current?.abort(), []);

  useEffect(() => {
    let active = true;
    async function read() {
      try {
        const {data, error} = await db!.rpc('my_anonymous_resume');
        if (!active) return;
        if (error) throw error;
        if (data) {
          setSummary({...emptySummary, ...data.metadata});
          setDocument({...emptyResume, ...data.document});
          setPublication(data.status);
        } else {
          const previous = await db!.rpc('my_candidate_public_cv_summary');
          if (!active) return;
          if (!previous.error && previous.data) setSummary({...emptySummary, ...previous.data});
        }
        setStatus('ready');
      } catch {
        if (active) setStatus('unavailable');
      }
    }
    void read();
    return () => { active = false; };
  }, []);

  async function suggestFromPdf(file: File) {
    parseRequest.current?.abort();
    const request = new AbortController();
    parseRequest.current = request;
    setFileStatus('reading');
    try {
      const {readCvFields} = await import('../lib/cv-pdf');
      const {fields} = await readCvFields(file, request.signal, () => {});
      if (request.signal.aborted) return;
      const suggested = cvSummarySuggestions(fields);
      const documentSuggestions = {...emptyResume,
        experience: fields.experience ?? '', education: fields.education ?? '',
        skills: fields.skills ?? '', languages: fields.languages ?? '',
      };
      const found = [...Object.values(suggested), ...Object.values(documentSuggestions)].some(value => value.length);
      const merge = (saved: string[], proposed: string[], limit: number) =>
        [...new Set([...saved, ...proposed])].slice(0, limit);
      if (found) {
        setSummary(current => ({
          ...current,
          previous_role_codes: merge(current.previous_role_codes, suggested.previous_role_codes, 3),
          skill_codes: merge(current.skill_codes, suggested.skill_codes, 8),
          employer_codes: merge(current.employer_codes, suggested.employer_codes, 3),
          education_code: current.education_code || suggested.education_code,
        }));
        setDocument(current => {
          const merged = {...current};
          for (const section of Object.keys(resumeSectionLimits) as (keyof ResumeDocument)[]) {
            merged[section] ||= withoutNiqqud(documentSuggestions[section]).slice(0,resumeSectionLimits[section]);
          }
          return merged;
        });
      }
      setFileStatus(found ? 'review' : 'empty');
    } catch {
      if (!request.signal.aborted) setFileStatus('error');
    }
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (fileStatus === 'reading' || status === 'saving') return;
    setMessage(null);
    if (!document.experience.trim() && !document.education.trim()) {
      setMessage('missing');
      setStatus('error');
      return;
    }
    setStatus('saving');
    try {
      const body = Object.fromEntries(Object.entries(document).map(([key,value]) => [key,withoutNiqqud(value).trim()]));
      const {error} = await db!.rpc('submit_anonymous_resume', {metadata: summary, document: body});
      if (error) {
        if (error.message === 'ANONYMOUS_RESUME_IDENTIFIERS') setMessage('identifiers');
        throw error;
      }
      setPublication('pending');
      setStatus('saved');
    } catch {
      setStatus('error');
    }
  }

  async function withdraw() {
    setStatus('saving');
    setMessage(null);
    try {
      const {error} = await db!.rpc('withdraw_anonymous_resume');
      if (error) throw error;
      setPublication('withdrawn');
      setMessage('removed');
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }

  return <section className="accountPreference candidatePublicPreference" aria-labelledby="candidate-public-preference">
    <div>
      <h2 id="candidate-public-preference">{he ? 'קורות חיים אנונימיים לפרסום' : 'Publish an anonymous resume'}</h2>
      <p>{he ? 'לאחר בדיקת האנונימיות ופרסום הגרסה ששלחתם, מעסיקים יוכלו לקרוא אותה גם בלי להתחבר. הקובץ המקורי נשאר פרטי. השמיטו שמות, פרטי קשר, מוסדות, תאריכים מדויקים ופרויקטים ייחודיים.' :
        'Once the version you submit is reviewed for anonymity and published, employers can read it without signing in. Your original file stays private. Omit names, contact details, institutions, exact dates and distinctive projects.'}</p>
      {status === 'loading' && <p role="status">{he ? 'טוענים את הפרטים…' : 'Loading your details…'}</p>}
      {status === 'unavailable' && <p role="status">{he ? 'פרסום קורות חיים אינו זמין כרגע.' : 'Resume publishing is currently unavailable.'}</p>}
      {publication === 'published' && <p role="status">{he ? 'קורות החיים האנונימיים מופיעים באתר.' : 'Your anonymous resume is published.'}</p>}
      {publication === 'pending' && <p role="status">{he ? 'הגרסה ששלחתם ממתינה לבדיקת אנונימיות.' : 'Your submitted version is awaiting an anonymity review.'}</p>}
      {publication === 'changes_requested' && <p role="status">{he ? 'נדרש תיקון לפני הפרסום. בדקו אם נותרו פרטים שמאפשרים לזהות אתכם ושלחו גרסה מעודכנת.' :
        'Changes are needed before publication. Check for identifying details and submit a revised version.'}</p>}
      {status !== 'loading' && status !== 'unavailable' && <form onSubmit={publish}>
        <fieldset disabled={status === 'saving'}>
          <RoleAndRegion lang={lang} value={summary} onChange={value => setSummary(current => ({...current, ...value}))}/>
          <label>
            {he ? 'טווח ניסיון' : 'Experience range'}
            <select value={summary.experience_band} onChange={event => setSummary({...summary, experience_band: event.target.value})}>
              {Object.entries(bands).map(([value, label]) => <option key={value} value={value}>{label[lang]}</option>)}
            </select>
          </label>
          <div className="publicCvImport">
            <label>{he ? 'הצעת פרטים מקורות חיים (PDF)' : 'Suggest details from a resume (PDF)'}
              <input type="file" accept="application/pdf,.pdf" onChange={event => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void suggestFromPdf(file);
              }}/>
            </label>
            <p role="status">{({
              idle: he ? 'קריאת הקובץ מתבצעת במכשיר. אפשר גם לבחור את הפרטים ידנית.' : 'The file is read on your device. You can also select details manually.',
              reading: he ? 'קוראים את הקובץ…' : 'Reading the file…',
              review: he ? 'מילאנו פרטים בטיוטה. ערכו את הטקסט והשמיטו פרטים שיכולים לזהות אתכם לפני השליחה.' : 'We added details to the draft. Edit the text and remove identifying details before submitting.',
              empty: he ? 'לא זוהו פרטים שניתן להציע. אפשר לבחור אותם ידנית.' : 'No supported details were found. You can select them manually.',
              error: he ? 'לא הצלחנו לקרוא את הקובץ. נסו PDF אחר או בחרו פרטים ידנית.' : 'We could not read the file. Try another PDF or select details manually.',
            })[fileStatus]}</p>
          </div>
          <PublishedOptions label={he ? 'תפקידים קודמים' : 'Previous roles'} options={previousRoles} values={summary.previous_role_codes}
            limit={3} onChange={values => setSummary({...summary, previous_role_codes: values})} lang={lang}/>
          <PublishedOptions label={he ? 'כישורים' : 'Skills'} options={skills} values={summary.skill_codes}
            limit={8} onChange={values => setSummary({...summary, skill_codes: values})} lang={lang}/>
          <PublishedOptions label={he ? 'מעסיקים קודמים' : 'Previous employers'} options={employers} values={summary.employer_codes}
            limit={3} onChange={values => setSummary({...summary, employer_codes: values})} lang={lang}/>
          <CatalogSelect label={he ? 'השכלה' : 'Education'} empty={he ? 'ללא ציון השכלה' : 'Do not show education'}
            options={education} value={summary.education_code}
            onChange={education_code => setSummary({...summary, education_code})} lang={lang}/>
          <div className="anonymousResumeBuilder">
            <h3>{he ? 'תוכן המסמך הציבורי' : 'Public resume contents'}</h3>
            {(Object.keys(resumeSectionLimits) as (keyof ResumeDocument)[]).map(section => <label key={section}>
              {sectionLabels[section][lang]}
              <textarea name={section} dir="auto" maxLength={resumeSectionLimits[section]} value={document[section]}
                onChange={event => setDocument({...document,[section]:event.target.value})}/>
            </label>)}
            <div className="anonymousResumeControls">
              <AnonymousResumeDialog lang={lang} label={he ? 'תצוגה לפני פרסום' : 'Preview before publishing'} showIcon={false}>
                <ResumeContents value={{metadata:summary,document}} lang={lang}/>
              </AnonymousResumeDialog>
              {(publication === 'published' || publication === 'pending') && <button type="button" className="outlineButton" onClick={() => void withdraw()}>
                {he ? 'ביטול הפרסום' : 'Withdraw from publication'}
              </button>}
            </div>
          </div>
          <div><button className="gradientButton" disabled={fileStatus === 'reading'}>{he ? 'שליחה לבדיקת אנונימיות' : 'Submit for anonymity review'}</button></div>
        </fieldset>
      </form>}
      {message === 'removed' && <p role="status">{he ? 'קורות החיים הוסרו מהעמוד הציבורי.' : 'Your resume was removed from the public page.'}</p>}
      {status === 'error' && <p role="alert">{message === 'identifiers'
        ? (he ? 'זוהו קישורים, פרטי קשר או מספרים מזהים. השמיטו אותם ונסו שוב.' : 'Links, contact details or identifying numbers were detected. Remove them and try again.')
        : message === 'missing'
          ? (he ? 'הוסיפו ניסיון תעסוקתי או השכלה לפני השליחה.' : 'Add work experience or education before submitting.')
          : (he ? 'הפעולה לא הושלמה. ודאו שכתובת המייל מאומתת ונסו שוב.' : 'The action did not complete. Verify your email and try again.')}</p>}
    </div>
  </section>;
}
