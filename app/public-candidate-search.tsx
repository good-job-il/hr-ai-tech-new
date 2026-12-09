'use client';

import {type FormEvent, type ReactNode, useEffect, useId, useRef, useState} from 'react';
import {fields, roles} from '../lib/career-taxonomy.mjs';
import {catalog, cvSummarySuggestions, publicCvEmployerCode, publicResumeKeywordGroups, publicResumePhrase} from '../lib/public-cv-search.mjs';
import {emptyResume, resumeSectionLimits, type AnonymousResume, type ResumeDocument} from '../lib/anonymous-resume';
import {regions} from '../lib/job-regions.mjs';
import {withoutNiqqud} from '../lib/hebrew-text.mjs';
import {db} from '../lib/supabase';
import UiIcon from './ui-icon';
import {AnonymousResumeDialog, ResumeContents, sectionLabels} from './anonymous-resume';
import './public-candidate-search.css';

const employerPageSizes = [20,50,70,100] as const;
type PageSize = typeof employerPageSizes[number];
type ResidencePage = {page:number; total:number; rows:{experience_band:keyof typeof bands | null}[]};
type MatchMode = 'all' | 'any' | 'phrase';
type SearchScope = 'resume' | 'experience' | 'roles' | 'skills' | 'education';
type SearchOrder = 'relevance' | 'latest';
const scopeLabels: Record<SearchScope,[string,string]> = {
  resume:['כל קורות החיים','Entire resume'], experience:['ניסיון תעסוקתי','Work experience'],
  roles:['תפקידים','Roles'], skills:['כישורים','Skills'], education:['השכלה','Education'],
};
const matchingLabels: Record<MatchMode,[string,string]> = {
  all:['כל המילים','All words'], any:['לפחות מילה אחת','Any word'], phrase:['ביטוי מדויק','Exact phrase'],
};

type Language = 'he' | 'en';
type Summary = {role_code: string; region_code: string; experience_band: string};
type AnonymousProfile = {role_code:string; experience_band:keyof typeof bands | null;
  experience_codes:string[]; previous_role_codes:string[]; workplace_codes:string[]};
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
  logistics:{he:'חברת הפצה או מרכז לוגיסטי',en:'Distribution company or logistics center'},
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

function AnonymousProfileDetails({row,title,field,lang,heading=true}:{row:AnonymousProfile;title:string;field?:string;lang:Language;heading?:boolean}){
  const he=lang==='he';
  const experienceBand=row.experience_band && bands[row.experience_band]?.[lang];
  const experience=(row.experience_codes??[]).flatMap(code=>experienceTypes[code]?.[lang]??[]);
  const previous=(row.previous_role_codes??[]).flatMap(code=>{
    const name=roles.find(role=>role.id===code)?.[lang];
    return name ? [withoutNiqqud(name)] : [];
  });
  const workplaces=(row.workplace_codes??[]).flatMap(code=>workplaceTypes[code]?.[lang]??[]);
  const empty=he?'אין מידע זמין להצגה':'No information available to display';
  return <div className="anonymousResumeContents">
    {heading&&<h3>{title}</h3>}
    {heading&&field&&<p>{field}</p>}
    <ProfileDetailSection title={he?'ניסיון תעסוקתי':'Work experience'} values={experienceBand?[experienceBand,...experience]:experience} empty={empty}/>
    <ProfileDetailSection title={he?'תפקידים קודמים':'Previous roles'} values={previous} empty={empty}/>
    <ProfileDetailSection title={he?'סוגי מקומות עבודה':'Types of workplaces'} values={workplaces} empty={empty}/>
  </div>;
}

function CatalogSelect({label, empty, options, value, onChange, lang}: {
  label: string; empty: string; options: Record<string, CatalogEntry>; value: string;
  onChange: (value: string) => void; lang: Language;
}) {
  return <label className="publicCandidateField">{label}
    <select value={value} onChange={event => onChange(event.target.value)}>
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

export function PublicCandidateSearch({lang, organizationSearch = false, residenceSearch = false, afterFilters, onCandidateTools}: {
  lang: Language; organizationSearch?: boolean; residenceSearch?: boolean; afterFilters?: ReactNode;
  onCandidateTools?: (section: 'pool' | 'saved') => void;
}) {
  const he = lang === 'he';
  const filtersId = useId();
  const [residenceCity, setResidenceCity] = useState('');
  const [residencePage, setResidencePage] = useState<ResidencePage | null>(null);
  const [residenceStatus, setResidenceStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const residenceVersion = useRef(0);
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState('');
  const [experience, setExperience] = useState('');
  const [skill, setSkill] = useState('');
  const [employer, setEmployer] = useState('');
  const [educationCode, setEducationCode] = useState('');
  const [matchMode, setMatchMode] = useState<MatchMode>('all');
  const [scope, setScope] = useState<SearchScope>('resume');
  const [secondaryOpen, setSecondaryOpen] = useState(false);
  const [secondaryQuery, setSecondaryQuery] = useState('');
  const [secondaryScope, setSecondaryScope] = useState<SearchScope>('experience');
  const [secondaryMode, setSecondaryMode] = useState<MatchMode>('all');
  const [period, setPeriod] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [throughDate, setThroughDate] = useState('');
  const [order, setOrder] = useState<SearchOrder>('relevance');
  const [detailed, setDetailed] = useState(true);
  const [pageSize, setPageSize] = useState<PageSize>(20);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [results, setResults] = useState<{
    rows: PublicResult[]; total: number; page: number; grouped: boolean;
    roleMatches: RolePage | null; rolePage: number; roleSearchError: boolean;
  } | null>(null);
  const rows = results?.rows ?? null;
  const pageHeading = useRef<HTMLParagraphElement>(null);
  const rolePageHeading = useRef<HTMLHeadingElement>(null);
  const number = new Intl.NumberFormat(he ? 'he-IL' : 'en');
  const searchVersion = useRef(0);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error' | 'missing' | 'incompatible'>('idle');
  const [publishedOnly, setPublishedOnly] = useState(false);
  const filterCount = [region, experience, skill, employer, educationCode, residenceCity.trim(), secondaryQuery.trim(), period].filter(Boolean).length
    + Number(matchMode !== 'all') + Number(scope !== 'resume');
  const cityMode = residenceSearch && !publishedOnly && residenceCity.trim().length > 0;
  const busy = status === 'loading' || residenceStatus === 'loading';
  const activeFilters = [
    {key:'region',label:regions.find(option => option.key === region)?.[lang],remove:() => setRegion('')},
    {key:'city',label:residenceCity.trim(),remove:() => setResidenceCity('')},
    {key:'experience',label:bands[experience as keyof typeof bands]?.[lang],remove:() => setExperience('')},
    {key:'skill',label:skills[skill]?.[lang],remove:() => setSkill('')},
    {key:'employer',label:employers[employer]?.[lang],remove:() => setEmployer('')},
    {key:'education',label:education[educationCode]?.[lang],remove:() => setEducationCode('')},
    {key:'mode',label:matchMode !== 'all' ? matchingLabels[matchMode][he ? 0 : 1] : undefined,remove:() => setMatchMode('all')},
    {key:'scope',label:scope !== 'resume' ? scopeLabels[scope][he ? 0 : 1] : undefined,remove:() => setScope('resume')},
    {key:'secondary',label:secondaryQuery.trim(),remove:() => setSecondaryQuery('')},
    {key:'period',label:period ? (he ? 'תקופת פרסום' : 'Publication period') : undefined,remove:() => {setPeriod('');setFromDate('');setThroughDate('');}},
  ].filter(filter => filter.label);

  function clearResults() {
    ++searchVersion.current;
    setResults(null);
    setStatus('idle');
  }

  function clearResidenceResults() {
    ++residenceVersion.current;
    setResidencePage(null);
    setResidenceStatus('idle');
  }

  async function searchResidence(page = 1, role = query, size = pageSize) {
    const city = residenceCity.trim();
    if (!residenceSearch || publishedOnly || city.length < 2 || !db) return;
    if (region || experience || skill || employer || educationCode || matchMode !== 'all' || scope !== 'resume' || secondaryQuery.trim() || period) {
      clearResults();
      clearResidenceResults();
      setStatus('incompatible');
      return;
    }
    clearResults();
    const version = ++residenceVersion.current;
    setResidenceStatus('loading');
    const {data, error} = await db.rpc('search_good_job_anonymous_residence_results', {
      city, page_number: page, job_title: role.trim() || null, page_size:size,
    }).then(result => result, () => ({data:null,error:true}));
    if (version !== residenceVersion.current) return;
    if (error || !Array.isArray(data?.rows) || !Number.isSafeInteger(data.total)) {
      setResidencePage(null);
      setResidenceStatus('error');
      return;
    }
    setResidencePage({page, rows:data.rows, total:data.total});
    setResidenceStatus('idle');
  }

  async function search(value: string, page = 1, fromPagination = false, rolePage = results?.rolePage ?? 1, size = pageSize, sort = order) {
    clearResidenceResults();
    const version = ++searchVersion.current;
    const typedEmployer = employer || scope !== 'resume' || matchMode === 'phrase' ? '' : publicCvEmployerCode(value);
    const employerCode = employer || typedEmployer;
    const groups = typedEmployer ? [] : publicResumeKeywordGroups(value);
    if (!fromPagination) {
      rolePage = 1;
      setResults(null);
    }
    const moreGroups = publicResumeKeywordGroups(secondaryQuery);
    const clauses = [
      ...(groups.length ? [{groups, scope, mode:matchMode, phrase:publicResumePhrase(value)}] : []),
      ...(moreGroups.length ? [{groups:moreGroups,scope:secondaryScope,mode:secondaryMode,phrase:publicResumePhrase(secondaryQuery)}] : []),
    ];
    if (!clauses.length && !region && !experience && !skill && !employerCode && !educationCode
      && !(period && (period !== 'range' || fromDate || throughDate))) {
      setStatus('missing');
      return;
    }
    setStatus('loading');
    if (!db) { setStatus('error'); return; }
    const roleCodes = organizationSearch && !publishedOnly && scope === 'resume' && matchMode !== 'phrase' && !moreGroups.length
      && !region && !experience && !skill && !employerCode && !educationCode && !period
      ? [...new Set(groups.flatMap(group => group.codes).filter(code => code.startsWith('role:')))]
          .filter(code => matchMode === 'any' || groups.every(group => group.codes.includes(code)))
          .map(code => code.slice(5)).slice(0, 24)
      : [];
    const unavailableRolePage = {page:{rows:[],total:0},error:true};
    const roleSearch = roleCodes.length ? db.rpc('organization_anonymous_role_results', {role_codes:roleCodes,page_number:rolePage,page_size:size})
      .then(({data,error}) => error || !Array.isArray(data?.rows) || !Number.isSafeInteger(data.total)
        ? unavailableRolePage : {page:data as RolePage,error:false}, () => unavailableRolePage) : null;
    try {
      const {data, error} = await db.rpc('search_published_resume_results', {
        clauses,
        region_code: region || null, experience_band: experience || null,
        skill_code: skill || null, employer_code: employerCode || null, education_code: educationCode || null,
        page_number: page, page_size:size, sort_mode:sort,
        period_days:period && period !== 'range' ? Number(period) : null,
        from_date:period === 'range' ? fromDate || null : null,
        through_date:period === 'range' ? throughDate || null : null,
      });
      const roleResponse = await roleSearch;
      if (version !== searchVersion.current) return;
      if (error || !Array.isArray(data?.rows) || !Number.isSafeInteger(data.total)) throw new Error('Search failed');
      setResults({rows:data.rows, total:data.total, page, grouped:!!employerCode,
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
    setScope('resume');
    setSecondaryQuery('');
    setSecondaryScope('experience');
    setSecondaryMode('all');
    setSecondaryOpen(false);
    setPeriod('');
    setFromDate('');
    setThroughDate('');
    setResidenceCity('');
    clearResidenceResults();
    clearResults();
  }

  function selectSearch(published: boolean) {
    setPublishedOnly(published);
    if (published) setResidenceCity('');
    clearResidenceResults();
    clearResults();
  }
  function changePageSize(size: PageSize) {
    setPageSize(size);
    if (residencePage) {
      clearResidenceResults();
      void searchResidence(1,query,size);
    } else void search(query,1,false,1,size);
  }
  function changeCriteria(update: () => void) {
    update();
    clearResults();
    clearResidenceResults();
  }

  return <section id="employer-resume-search" className="publicCandidateSearch employerSearchWorkspace" aria-label={he ? 'חיפוש מועמדים' : 'Find candidates'}>
    <div className="publicCandidateSearchHeading">
      <span aria-hidden="true"><UiIcon name="search" size={22}/></span>
      <div><h2>{he ? 'חיפוש בקורות חיים' : 'Search candidate resumes'}</h2>
        <p>{he ? 'קורות חיים אנונימיים מלאים שעברו בדיקה לפני הפרסום.' :
          'Full anonymous resumes reviewed before publication.'}</p></div>
    </div>
    {onCandidateTools && <nav className="employerSearchTabs" aria-label={he ? 'סוגי חיפוש וכלי גיוס' : 'Search modes and recruiting tools'}>
      <button type="button" aria-pressed={!publishedOnly} onClick={() => selectSearch(false)}>{he ? 'חיפוש במאגר' : 'Search the pool'}</button>
      <button type="button" aria-pressed={publishedOnly} onClick={() => selectSearch(true)}>{he ? 'קורות חיים שפורסמו' : 'Published resumes'}</button>
      <button type="button" onClick={() => onCandidateTools('saved')}>{he ? 'מועדפים בארגון' : 'Organization favorites'}</button>
      <button type="button" onClick={() => onCandidateTools('pool')}>{he ? 'חיפושים שמורים בארגון' : 'Organization saved searches'}</button>
    </nav>}
    <form role="search" aria-label={he ? 'חיפוש קורות חיים אנונימיים' : 'Search anonymous resumes'} onSubmit={event => {
      event.preventDefault();
      if (cityMode && residenceCity.trim().length < 2) { clearResults(); setStatus('missing'); }
      else if (cityMode) void searchResidence();
      else void search(query);
    }}>
      <fieldset disabled={busy}>
        <div className="publicCandidateSearchRow">
          <label className="publicCandidateField">
            {he ? 'תפקיד או מילות מפתח' : 'Role or keywords'}
            <input type="search" dir={he ? 'rtl' : 'ltr'} maxLength={120}
              placeholder={he ? 'למשל, ניתוח נתונים, Excel' : 'e.g. Data analysis, Excel'}
              value={query} onChange={event => { setQuery(event.target.value); clearResults(); clearResidenceResults(); }}/>
          </label>
          <label className="publicCandidateField">
            {he ? 'חיפוש בתוך' : 'Search in'}
            <select value={scope} onChange={event => changeCriteria(() => setScope(event.target.value as SearchScope))}>
              {Object.entries(scopeLabels).map(([key,label]) => <option key={key} value={key}>{label[he ? 0 : 1]}</option>)}
            </select>
          </label>
          <button type="button" className="outlineButton publicCandidateFilterButton"
            aria-controls={filtersId} aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
            <UiIcon name="settings" size={18}/>{he ? 'מסננים' : 'Filters'}{filterCount > 0 && <span>{filterCount}</span>}
          </button>
          <button className="gradientButton publicCandidateSubmit"><UiIcon name="search" size={18}/>{he ? 'חיפוש' : 'Search'}</button>
        </div>
        {activeFilters.length > 0 && <div className="publicCvChips" aria-label={he ? 'מסננים פעילים' : 'Active filters'}>
          {activeFilters.map(({key,label,remove}) => <button type="button" key={key} onClick={() => {
            remove(); clearResults(); clearResidenceResults();
          }} aria-label={he ? 'הסרת מסנן: ' + label : 'Remove filter: ' + label}>{label} <span aria-hidden="true">×</span></button>)}
        </div>}
        <div id={filtersId} className="publicCandidateFilterPanel" hidden={!filtersOpen}>
          <label className="publicCandidateField">
            {he ? 'אזור עבודה' : 'Work region'}
            <select value={region} onChange={event => { setRegion(event.target.value); clearResults(); }}>
              <option value="">{he ? 'כל האזורים' : 'All regions'}</option>
              {regions.map(option => <option key={option.key} value={option.key}>{option[lang]}</option>)}
            </select>
          </label>
          {residenceSearch && !publishedOnly && <label className="publicCandidateField">
            {he ? 'עיר מגורים' : 'City of residence'}
            <input type="search" minLength={2} maxLength={100}
              value={residenceCity} onChange={event => {
                setResidenceCity(event.target.value);
                clearResults();
                clearResidenceResults();
              }}/>
          </label>}
          <CatalogSelect label={he ? 'כישור מקצועי' : 'Skill'} empty={he ? 'כל הכישורים' : 'Any skill'}
            options={skills} value={skill} onChange={value => {setSkill(value); clearResults();}} lang={lang}/>
          <CatalogSelect label={he ? 'מעסיק קודם' : 'Previous employer'} empty={he ? 'כל המעסיקים' : 'Any employer'}
            options={employers} value={employer} onChange={value => {setEmployer(value); clearResults();}} lang={lang}/>
          <CatalogSelect label={he ? 'השכלה' : 'Education'} empty={he ? 'כל רמות ההשכלה' : 'Any education level'}
            options={education} value={educationCode} onChange={value => {setEducationCode(value); clearResults();}} lang={lang}/>
          {employer && <p className="publicCandidateFilterNote">{he ?
            'סינון לפי מעסיק קודם מציג קבוצות של שלושה מועמדים תואמים לפחות. כדי לפתוח קורות חיים, חפשו בלי מסנן המעסיק.' :
            'Previous employer filtering shows groups of at least three matching candidates. Search without this filter to open a resume.'}</p>}
          <label className="publicCandidateField">
            {he ? 'טווח ניסיון' : 'Experience range'}
            <select value={experience} onChange={event => { setExperience(event.target.value); clearResults(); }}>
              <option value="">{he ? 'כל טווחי הניסיון' : 'Any experience'}</option>
              {Object.entries(bands).filter(([key]) => key !== 'undisclosed').map(([key,label]) =>
                <option key={key} value={key}>{label[lang]}</option>)}
            </select>
          </label>
          <label className="publicCandidateField">
            {he ? 'התאמת מילים' : 'Keyword matching'}
            <select value={matchMode} onChange={event => changeCriteria(() => setMatchMode(event.target.value as MatchMode))}>
              {Object.entries(matchingLabels).map(([key,label]) => <option key={key} value={key}>{label[he ? 0 : 1]}</option>)}
            </select>
          </label>
          <label className="publicCandidateField">
            {he ? 'תקופת פרסום קורות החיים' : 'Resume publication period'}
            <select value={period} onChange={event => changeCriteria(() => setPeriod(event.target.value))}>
              <option value="">{he ? 'כל התקופות' : 'Any date'}</option>
              <option value="1">{he ? 'יממה' : 'Past day'}</option>
              <option value="3">{he ? 'שלושה ימים' : 'Past three days'}</option>
              <option value="7">{he ? 'שבוע' : 'Past week'}</option>
              <option value="30">{he ? 'חודש' : 'Past month'}</option>
              <option value="365">{he ? 'שנה' : 'Past year'}</option>
              <option value="range">{he ? 'טווח מותאם' : 'Custom range'}</option>
            </select>
          </label>
          {period === 'range' && <>
            <label className="publicCandidateField">{he ? 'פורסם מתאריך' : 'Published from'}
              <input type="date" value={fromDate} max={throughDate || undefined} onChange={event => changeCriteria(() => setFromDate(event.target.value))}/>
            </label>
            <label className="publicCandidateField">{he ? 'פורסם עד תאריך' : 'Published through'}
              <input type="date" value={throughDate} min={fromDate || undefined} onChange={event => changeCriteria(() => setThroughDate(event.target.value))}/>
            </label>
          </>}
          <div className="publicCandidateSecondary">
            {secondaryOpen ? <>
              <label className="publicCandidateField">
                {he ? 'מילים נוספות' : 'Additional keywords'}
                <input type="search" maxLength={120} value={secondaryQuery} onChange={event => changeCriteria(() => setSecondaryQuery(event.target.value))}/>
              </label>
              <label className="publicCandidateField">
                {he ? 'חיפוש המילים הנוספות בתוך' : 'Search additional keywords in'}
                <select value={secondaryScope} onChange={event => changeCriteria(() => setSecondaryScope(event.target.value as SearchScope))}>
                  {Object.entries(scopeLabels).map(([key,label]) => <option key={key} value={key}>{label[he ? 0 : 1]}</option>)}
                </select>
              </label>
              <label className="publicCandidateField">
                {he ? 'התאמת מילים נוספות' : 'Additional keyword matching'}
                <select value={secondaryMode} onChange={event => changeCriteria(() => setSecondaryMode(event.target.value as MatchMode))}>
                  {Object.entries(matchingLabels).map(([key,label]) => <option key={key} value={key}>{label[he ? 0 : 1]}</option>)}
                </select>
              </label>
              <button type="button" className="outlineButton" onClick={() => changeCriteria(() => {setSecondaryOpen(false);setSecondaryQuery('');})}>
                {he ? 'הסרת שורה' : 'Remove row'}
              </button>
            </> : <button type="button" className="outlineButton" onClick={() => setSecondaryOpen(true)}>
              {he ? 'הוספת שורת חיפוש' : 'Add a search row'}
            </button>}
          </div>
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
        if (cityMode) void searchResidence(1,label);
        else void search(label);
      }}>{withoutNiqqud(role[lang])}</button>)}
    </div>
    {afterFilters}
    {(results || residencePage) && <div className="employerResultsControls">
      {results && !results.grouped && <label className="publicCandidateField">
        {he ? 'מיון קורות חיים שפורסמו' : 'Sort published resumes'}
        <select value={order} disabled={busy} onChange={event => {
          const value = event.target.value as SearchOrder;
          setOrder(value);
          void search(query,1,false,1,pageSize,value);
        }}>
          <option value="relevance">{he ? 'לפי התאמה' : 'By relevance'}</option>
          <option value="latest">{he ? 'לפי מועד הפרסום' : 'By publication date'}</option>
        </select>
      </label>}
      <label className="publicCandidateField">
        {he ? 'תוצאות לעמוד' : 'Results per page'}
        <select value={pageSize} disabled={busy} onChange={event => changePageSize(Number(event.target.value) as PageSize)}>
          {employerPageSizes.map(size => <option key={size} value={size}>{number.format(size)}</option>)}
        </select>
      </label>
      {results && !results.grouped && <label className="publicCandidateField">
        {he ? 'תצוגה' : 'View'}
        <select value={detailed ? 'detailed' : 'compact'} onChange={event => setDetailed(event.target.value === 'detailed')}>
          <option value="compact">{he ? 'קומפקטית' : 'Compact'}</option>
          <option value="detailed">{he ? 'מפורטת' : 'Detailed'}</option>
        </select>
      </label>}
    </div>}
    {residenceSearch && residenceStatus !== 'idle' && <p role="status">
      {residenceStatus === 'loading'
        ? (he ? 'מחפשים במאגר הארגון…' : 'Searching the organization pool…')
        : (he ? 'לא ניתן לטעון תוצאות ממאגר הארגון כרגע.' : 'Organization pool results are temporarily unavailable.')}
    </p>}
    {residenceSearch && residencePage && <section className="publicRoleMatches" aria-live="polite">
      <h3>{he ? 'תוצאות אנונימיות ממאגר הארגון' : 'Anonymous results from the organization pool'}</h3>
      <p>{[query.trim(), residenceCity.trim()].filter(Boolean).join(" · ")}</p>
      <div className="anonymousRoleResultBar">
        <strong>{number.format(residencePage.total)} {he ? 'תוצאות' : 'results'}</strong>
        {residencePage.rows.length > 0 && <span>{number.format((residencePage.page - 1) * pageSize + 1)}–{number.format((residencePage.page - 1) * pageSize + residencePage.rows.length)}</span>}
      </div>
      {residencePage.rows.length > 0 ? <ul className="publicCandidateResults">
        {residencePage.rows.map(({experience_band}, index) => {
          const position = (residencePage.page - 1) * pageSize + index + 1;
          return <li key={position}>
            <h4>{he ? 'פרופיל אנונימי' : 'Anonymous profile'} {number.format(position)}</h4>
            <p>{experience_band && bands[experience_band] ? bands[experience_band][lang]
              : (he ? 'ניסיון מקצועי לא צוין' : 'Professional experience not specified')}</p>
          </li>;
        })}
      </ul> : <p>{he ? 'לא נמצאו מועמדים בעיר שחיפשתם.' : 'No candidates match the city you searched for.'}</p>}
      {residencePage.total > pageSize && <nav className="publicCandidatePagination"
        aria-label={he ? 'עמודי תוצאות לפי עיר מגורים' : 'City search result pages'}>
        <button type="button" className="outlineButton" disabled={residenceStatus === 'loading' || residencePage.page === 1}
          onClick={() => void searchResidence(residencePage.page - 1)}>{he ? 'לעמוד הקודם' : 'Previous page'}</button>
        <span>{he ? 'עמוד' : 'Page'} {number.format(residencePage.page)} / {number.format(Math.ceil(residencePage.total / pageSize))}</span>
        <button type="button" className="outlineButton"
          disabled={residenceStatus === 'loading' || residencePage.page * pageSize >= residencePage.total}
          onClick={() => void searchResidence(residencePage.page + 1)}>{he ? 'לעמוד הבא' : 'Next page'}</button>
      </nav>}
    </section>}
    <div aria-live="polite" aria-busy={status === 'loading'}>
      {status === 'loading' && <p>{he ? 'מחפשים קורות חיים…' : 'Finding resumes…'}</p>}
      {status === 'error' && <p role="alert">{he ? 'החיפוש אינו זמין כרגע. אפשר לנסות שוב.' : 'Search is temporarily unavailable. Please try again.'}</p>}
      {status === 'missing' && <p role="status">{he ? 'הקלידו מילות חיפוש או בחרו מסנן.' : 'Enter a keyword or choose a filter.'}</p>}
      {status === 'incompatible' && <p role="alert">{he ? 'חיפוש לפי עיר מגורים תומך בשילוב עם תפקיד. הסירו את מסנני קורות החיים שפורסמו או את עיר המגורים כדי להמשיך.' : 'City search can be combined with a role. Clear the published-resume filters or the city of residence to continue.'}</p>}
      {results?.roleMatches && <section className="publicRoleMatches" aria-label={he ? 'פרופילים אנונימיים' : 'Anonymous profiles'}>
        <h3 tabIndex={-1} ref={rolePageHeading}>{he ? 'פרופילים אנונימיים' : 'Anonymous profiles'}</h3>
        {results.roleSearchError ? <p role="status">{he ? 'לא ניתן לטעון את הפרופילים כרגע.' : 'Profiles are temporarily unavailable.'}</p> :
          results.roleMatches.total > 0 ? <>
            <div className="anonymousRoleResultBar">
              <strong>{number.format(results.roleMatches.total)} {he ? 'תוצאות' : 'results'}</strong>
              {results.roleMatches.rows.length > 0 && <span>{number.format((results.rolePage - 1) * pageSize + 1)}–{number.format((results.rolePage - 1) * pageSize + results.roleMatches.rows.length)}</span>}
            </div>
            <ul className="publicCandidateResults">{results.roleMatches.rows.map((row,index) => {
              const role = roles.find(item => item.id === row.role_code);
              const field = role && fields.find(item => item.id === role.field);
              const title = role && withoutNiqqud(role[lang]);
              const experienceLabel = row.experience_band && bands[row.experience_band]?.[lang];
              const position = (results.rolePage-1)*pageSize+index+1;
              return title && <li key={position} className="employerProfileCard">
                <div className="employerProfileHeading">
                  <span className="employerProfileIcon"><UiIcon name="person" size={21}/></span>
                  <div>
                    <h4>{title}</h4>
                    {field && <p>{withoutNiqqud(field[lang])}</p>}
                    {experienceLabel && <p>{experienceLabel}</p>}
                  </div>
                </div>
                <AnonymousResumeDialog lang={lang} label={he ? 'צפייה בפרופיל אנונימי' : 'View anonymous profile'}>
                  <AnonymousProfileDetails row={row} title={title} field={field&&withoutNiqqud(field[lang])} lang={lang}/>
                </AnonymousResumeDialog>
                {detailed && <div className="employerProfileExpanded">
                  <AnonymousProfileDetails row={row} title={title} lang={lang} heading={false}/>
                </div>}
              </li>;
            })}</ul>
            {results.roleMatches.total > pageSize && <nav className="publicCandidatePagination" aria-label={he ? 'עמודי פרופילים אנונימיים' : 'Anonymous profile pages'}>
              <button type="button" className="outlineButton" disabled={status === 'loading' || results.rolePage === 1}
                onClick={() => void search(query, results.page, true, results.rolePage-1)}>{he ? 'לעמוד הקודם' : 'Previous page'}</button>
              <span>{he ? 'עמוד' : 'Page'} {number.format(results.rolePage)} / {number.format(Math.ceil(results.roleMatches.total/pageSize))}</span>
              <button type="button" className="outlineButton" disabled={status === 'loading' || results.rolePage*pageSize >= results.roleMatches.total}
                onClick={() => void search(query, results.page, true, results.rolePage+1)}>{he ? 'לעמוד הבא' : 'Next page'}</button>
            </nav>}
          </> : <p>{he ? 'לא נמצאו פרופילים אנונימיים להצגה בתפקיד הזה.' : 'No anonymous profiles can be displayed for this role.'}</p>}
      </section>}
      {results?.grouped && !employer && <p className="publicCandidateFeedback">{he ?
        'חיפוש לפי חברה קודמת מציג קבוצות של שלושה מועמדים תואמים לפחות.' :
        'Previous employer search shows groups of at least three matching candidates.'}</p>}
      {results && <p className="publicCandidateFeedback" tabIndex={-1} ref={pageHeading}>
        <strong>{number.format(results.total)} {results.grouped ? (he ? 'קבוצות תואמות' : 'matching groups') : (he ? 'קורות חיים שפורסמו' : 'published resumes')}</strong>
        {rows?.length ? <> · {number.format((results.page - 1) * pageSize + 1)}–{number.format((results.page - 1) * pageSize + rows.length)}</> : null}
      </p>}
      {rows && (rows.length ? <ul className="publicCandidateResults">
        {rows.map((row, index) => {
          const title = roles.find(role => role.id === row.role_code);
          const region = regions.find(region => region.key === row.region_code);
          const band = bands[row.experience_band as keyof typeof bands];
          if (!title || !region) return null;
          return <li key={row.document_key ?? index}>
            <h3>{withoutNiqqud(title[lang])}</h3>
            <p>{[region[lang], row.experience_band !== 'undisclosed' ? band?.[lang] : null].filter(Boolean).join(' · ')}</p>
            {detailed && row.education_code && education[row.education_code] && <p>{education[row.education_code][lang]}</p>}
            {detailed && <div className="publicCvChips">{row.skill_codes.filter(code => skills[code]).map(code =>
              <span key={code}>{skills[code][lang]}</span>
            )}</div>}
            {row.document_key && <PublicResumeButton lang={lang} documentKey={row.document_key}/>}
          </li>;
        })}
      </ul> : !results?.roleMatches?.total && <div className="publicCandidateFeedback">
        <p>{he ? 'לא נמצאו קורות חיים שפורסמו לחיפוש הזה.' : 'No published resumes match this search.'}</p>
        <button type="button" className="outlineButton" onClick={() => setFiltersOpen(true)}>{he ? 'עריכת מסננים' : 'Edit filters'}</button>
        {filterCount > 0 && <button type="button" className="outlineButton" onClick={resetFilters}>{he ? 'ניקוי מסננים' : 'Clear filters'}</button>}
      </div>)}
      {results && (results.page > 1 || results.total > pageSize) && <nav className="publicCandidatePagination" aria-label={he ? 'עמודי תוצאות' : 'Search result pages'}>
        <button type="button" className="outlineButton" disabled={status === 'loading' || results.page === 1}
          onClick={() => void search(query, results.page - 1, true)}>{he ? 'לעמוד הקודם' : 'Previous page'}</button>
        <button type="button" className="outlineButton" disabled={status === 'loading' || results.page*pageSize >= results.total}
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
