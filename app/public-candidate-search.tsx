'use client';

import {type FormEvent, useEffect, useId, useRef, useState} from 'react';
import {fields, roles} from '../lib/career-taxonomy.mjs';
import {catalog, cvSummarySuggestions, publicCvKeywordGroups} from '../lib/public-cv-search.mjs';
import {regions} from '../lib/job-regions.mjs';
import {withoutNiqqud} from '../lib/hebrew-text.mjs';
import {db} from '../lib/supabase';
import UiIcon from './ui-icon';
import './public-candidate-search.css';

type Language = 'he' | 'en';
type Summary = {role_code: string; region_code: string; experience_band: string};
type PublicResult = Summary & {skill_codes: string[]; education_code: string | null};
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
const roleExamples = ['accountant', 'customer-service', 'warehouse-manager']
  .map(id => roles.find(role => role.id === id))
  .filter(role => role !== undefined);
const bands = {
  undisclosed: {he: 'ללא ציון ניסיון', en: 'Do not show experience'},
  entry: {he: 'בתחילת הדרך', en: 'Early career'},
  'one-to-three': {he: '1–3 שנות ניסיון', en: '1–3 years of experience'},
  'four-to-six': {he: '4–6 שנות ניסיון', en: '4–6 years of experience'},
  'seven-plus': {he: '7 שנות ניסיון ומעלה', en: '7+ years of experience'},
} as const;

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
    {values.length < limit && <CatalogSelect label={label} empty={lang === 'he' ? 'הוספה לתקציר' : 'Add to summary'}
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

export function PublicCandidateSearch({lang}: {lang: Language}) {
  const he = lang === 'he';
  const filtersId = useId();
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState('');
  const [experience, setExperience] = useState('');
  const [skill, setSkill] = useState('');
  const [employer, setEmployer] = useState('');
  const [educationCode, setEducationCode] = useState('');
  const [matchMode, setMatchMode] = useState<'all' | 'any'>('all');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [rows, setRows] = useState<PublicResult[] | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error' | 'missing'>('idle');
  const filterCount = [region, experience, skill, employer, educationCode].filter(Boolean).length + Number(matchMode !== 'all');

  function clearResults() {
    setRows(null);
    setStatus('idle');
  }

  async function search(value: string) {
    setRows(null);
    const groups = publicCvKeywordGroups(value);
    if (!groups.length && !region && !experience && !skill && !employer && !educationCode) {
      setStatus('missing');
      return;
    }
    setStatus('loading');
    try {
      const {data, error} = await db!.rpc('search_anonymous_candidate_cvs', {
        keyword_groups: groups, match_mode: matchMode,
        region_code: region || null, experience_band: experience || null,
        skill_code: skill || null, employer_code: employer || null, education_code: educationCode || null,
      });
      if (error || !Array.isArray(data)) throw new Error('Search failed');
      setRows(data);
      setStatus('idle');
    } catch {
      setStatus('error');
    }
  }

  function resetFilters() {
    setRegion('');
    setExperience('');
    setSkill('');
    setEmployer('');
    setEducationCode('');
    setMatchMode('all');
    clearResults();
  }

  return <section className="publicCandidateSearch" aria-label={he ? 'חיפוש מועמדים' : 'Find candidates'}>
    <div className="publicCandidateSearchHeading">
      <span aria-hidden="true"><UiIcon name="search" size={22}/></span>
      <div><h2>{he ? 'חיפוש בקורות חיים' : 'Search candidate resumes'}</h2>
        <p>{he ? 'אפשר לחפש בפרטים מקצועיים שמועמדים בחרו לפרסם באופן אנונימי.' :
          'Search professional details that candidates have chosen to publish anonymously.'}</p></div>
    </div>
    <form role="search" aria-label={he ? 'חיפוש תקצירי מועמדים' : 'Search candidate summaries'} onSubmit={event => {
      event.preventDefault();
      void search(query);
    }}>
      <fieldset disabled={status === 'loading'}>
        <div className="publicCandidateSearchRow">
          <label className="publicCandidateField">
            {he ? 'תפקיד או מילות מפתח' : 'Role or keywords'}
            <input type="search" dir={he ? 'rtl' : 'ltr'} maxLength={120}
              placeholder={he ? 'למשל, ניתוח נתונים, Excel' : 'e.g. Data analysis, Excel'}
              value={query} onChange={event => { setQuery(event.target.value); clearResults(); }}/>
          </label>
          <button type="button" className="outlineButton publicCandidateFilterButton"
            aria-controls={filtersId} aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
            <UiIcon name="settings" size={18}/>{he ? 'מסננים' : 'Filters'}{filterCount > 0 && <span>{filterCount}</span>}
          </button>
          <button className="gradientButton publicCandidateSubmit"><UiIcon name="search" size={18}/>{he ? 'חיפוש' : 'Search'}</button>
        </div>
        <div id={filtersId} className="publicCandidateFilterPanel" hidden={!filtersOpen}>
          <label className="publicCandidateField">
            {he ? 'אזור עבודה' : 'Work region'}
            <select value={region} onChange={event => { setRegion(event.target.value); clearResults(); }}>
              <option value="">{he ? 'כל האזורים' : 'All regions'}</option>
              {regions.map(option => <option key={option.key} value={option.key}>{option[lang]}</option>)}
            </select>
          </label>
          <CatalogSelect label={he ? 'כישור מקצועי' : 'Skill'} empty={he ? 'כל הכישורים' : 'Any skill'}
            options={skills} value={skill} onChange={value => {setSkill(value); clearResults();}} lang={lang}/>
          <CatalogSelect label={he ? 'מעסיק קודם' : 'Previous employer'} empty={he ? 'כל המעסיקים' : 'Any employer'}
            options={employers} value={employer} onChange={value => {setEmployer(value); clearResults();}} lang={lang}/>
          <CatalogSelect label={he ? 'השכלה' : 'Education'} empty={he ? 'כל רמות ההשכלה' : 'Any education level'}
            options={education} value={educationCode} onChange={value => {setEducationCode(value); clearResults();}} lang={lang}/>
          {employer && <p className="publicCandidateFilterNote">{he ?
            'לשמירה על פרטיות, סינון לפי מעסיק מציג רק קבוצות של שלושה תקצירים תואמים לפחות.' :
            'To protect privacy, employer filters show only groups of at least three matching summaries.'}</p>}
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
            <select value={matchMode} onChange={event => { setMatchMode(event.target.value === 'any' ? 'any' : 'all'); clearResults(); }}>
              <option value="all">{he ? 'כל המילים' : 'All words'}</option>
              <option value="any">{he ? 'לפחות מילה אחת' : 'Any word'}</option>
            </select>
          </label>
          {filterCount > 0 && <button type="button" className="publicCandidateReset" onClick={resetFilters}>
            {he ? 'ניקוי מסננים' : 'Clear filters'}
          </button>}
        </div>
      </fieldset>
    </form>
    <div className="publicCandidateExamples">
      <span>{he ? 'חיפושים לדוגמה' : 'Try a role'}</span>
      {roleExamples.map(role => <button type="button" key={role.id} disabled={status === 'loading'} onClick={() => {
        const label = withoutNiqqud(role[lang]);
        setQuery(label);
        void search(label);
      }}>{withoutNiqqud(role[lang])}</button>)}
    </div>
    <div aria-live="polite" aria-busy={status === 'loading'}>
      {status === 'loading' && <p>{he ? 'מחפשים תקצירים…' : 'Finding summaries…'}</p>}
      {status === 'error' && <p role="alert">{he ? 'החיפוש אינו זמין כרגע. אפשר לנסות שוב.' : 'Search is temporarily unavailable. Please try again.'}</p>}
      {status === 'missing' && <p role="status">{he ? 'הקלידו מילות חיפוש או בחרו מסנן.' : 'Enter a keyword or choose a filter.'}</p>}
      {rows && (rows.length ? <ul className="publicCandidateResults">
        {rows.map((row, index) => {
          const title = roles.find(role => role.id === row.role_code);
          const region = regions.find(region => region.key === row.region_code);
          const band = bands[row.experience_band as keyof typeof bands];
          if (!title || !region) return null;
          return <li key={index}>
            <h3>{withoutNiqqud(title[lang])}</h3>
            <p>{[region[lang], row.experience_band !== 'undisclosed' ? band?.[lang] : null].filter(Boolean).join(' · ')}</p>
            {row.education_code && education[row.education_code] && <p>{education[row.education_code][lang]}</p>}
            <div className="publicCvChips">{row.skill_codes.filter(code => skills[code]).map(code =>
              <span key={code}>{skills[code][lang]}</span>
            )}</div>
          </li>;
        })}
      </ul> : <p className="publicCandidateFeedback">{he ? 'לא נמצאו תקצירים שפורסמו לחיפוש הזה. נסו מילות חיפוש אחרות או הרחיבו את המסננים.' : 'No published summaries match. Try different keywords or broaden your filters.'}</p>)}
    </div>
  </section>;
}

export function CandidatePublicSummaryPreference({lang}: {lang: Language}) {
  const he = lang === 'he';
  const [summary, setSummary] = useState(emptySummary);
  const [published, setPublished] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [status, setStatus] = useState<'loading' | 'unavailable' | 'ready' | 'saving' | 'saved' | 'error'>('loading');
  const [fileStatus, setFileStatus] = useState<'idle' | 'reading' | 'review' | 'empty' | 'error'>('idle');
  const parseRequest = useRef<AbortController | null>(null);

  useEffect(() => () => parseRequest.current?.abort(), []);

  useEffect(() => {
    let active = true;
    async function read() {
      try {
        const {data, error} = await db!.rpc('my_candidate_public_cv_summary');
        if (!active) return;
        if (error) throw error;
        if (data) {
          setSummary(data);
          setPublished(true);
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
      const found = Object.values(suggested).some(value => value.length);
      const merge = (saved: string[], proposed: string[], limit: number) =>
        [...new Set([...saved, ...proposed])].slice(0, limit);
      if (found) {
        setAgreed(false);
        setSummary(current => ({
          ...current,
          previous_role_codes: merge(current.previous_role_codes, suggested.previous_role_codes, 3),
          skill_codes: merge(current.skill_codes, suggested.skill_codes, 8),
          employer_codes: merge(current.employer_codes, suggested.employer_codes, 3),
          education_code: current.education_code || suggested.education_code,
        }));
      }
      setFileStatus(found ? 'review' : 'empty');
    } catch {
      if (!request.signal.aborted) setFileStatus('error');
    }
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!agreed || fileStatus === 'reading') return;
    setStatus('saving');
    try {
      const {error} = await db!.rpc('publish_my_candidate_cv_summary', {...summary, consent_version: '2026-12-08-public-cv-v1'});
      if (error) throw error;
      setPublished(true);
      setAgreed(false);
      setStatus('saved');
    } catch {
      setStatus('error');
    }
  }

  return <section className="accountPreference candidatePublicPreference" aria-labelledby="candidate-public-preference">
    <div>
      <h2 id="candidate-public-preference">{he ? 'תקציר מקצועי אנונימי' : 'Anonymous career summary'}</h2>
      <p>{he ? 'התקציר יהיה זמין לחיפוש גם בלי התחברות. הקובץ המקורי, שמך ופרטי הקשר שלך נשארים פרטיים. מעסיקים קודמים משמשים לסינון בלבד.' :
        'Visitors can search your summary without signing in. Your original file, name and contact details stay private. Previous employers are used only as a filter.'}</p>
      {status === 'loading' && <p role="status">{he ? 'טוענים את התקציר…' : 'Loading your summary…'}</p>}
      {status === 'unavailable' && <p role="status">{he ? 'פרסום תקציר אינו זמין כרגע.' : 'Publishing a summary is currently unavailable.'}</p>}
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
              review: he ? 'בדקו את ההצעות לפני הפרסום. אפשר להסיר או להוסיף פרטים.' : 'Review the suggestions before publishing. You can remove or add details.',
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
          <label className="publicSummaryConsent">
            <input type="checkbox" required checked={agreed} onChange={event => setAgreed(event.target.checked)}/>
            <span>{he ? 'אני מסכים לפרסם את התקציר האנונימי בעמוד הציבורי.' : 'I agree to publish this anonymous summary on the public page.'}</span>
          </label>
          <div><button className="gradientButton" disabled={!agreed || fileStatus === 'reading'}>{published ? (he ? 'עדכון התקציר' : 'Update summary') : (he ? 'פרסום התקציר' : 'Publish summary')}</button></div>
        </fieldset>
      </form>}
      {status === 'saved' && <p role="status">{he ? 'התקציר פורסם.' : 'Your summary was published.'}</p>}
      {status === 'error' && <p role="alert">{he ? 'הפרסום לא הצליח. יש לוודא שכתובת המייל מאומתת ולנסות שוב.' : 'Publishing failed. Verify your email and try again.'}</p>}
    </div>
  </section>;
}
