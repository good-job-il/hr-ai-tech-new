'use client';

import {type FormEvent, useEffect, useId, useState} from 'react';
import {fields, matchingPublicRoleCodes, roles} from '../lib/career-taxonomy.mjs';
import {regions} from '../lib/job-regions.mjs';
import {withoutNiqqud} from '../lib/hebrew-text.mjs';
import {db} from '../lib/supabase';
import UiIcon from './ui-icon';
import './public-candidate-search.css';

type Language = 'he' | 'en';
type Summary = {role_code: string; region_code: string; experience_band: string};
const emptySummary = {role_code: '', region_code: '', experience_band: 'undisclosed'};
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
  const [matchMode, setMatchMode] = useState<'all' | 'any'>('all');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [rows, setRows] = useState<Summary[] | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const filterCount = Number(Boolean(region)) + Number(Boolean(experience)) + Number(matchMode !== 'all');

  function clearResults() {
    setRows(null);
    setStatus('idle');
  }

  async function search(value: string) {
    setRows(null);
    const roleCodes = matchingPublicRoleCodes(value, matchMode);
    if (!roleCodes.length) {
      setRows([]);
      setStatus('idle');
      return;
    }
    setStatus('loading');
    try {
      const {data, error} = await db!.rpc('filter_candidate_public_summaries', {
        role_codes: roleCodes, region_code: region || null, experience_band: experience || null,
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
    setMatchMode('all');
    clearResults();
  }

  return <section className="publicCandidateSearch" aria-label={he ? 'חיפוש מועמדים' : 'Find candidates'}>
    <form role="search" aria-label={he ? 'חיפוש תקצירי מועמדים' : 'Search candidate summaries'} onSubmit={event => {
      event.preventDefault();
      void search(query);
    }}>
      <fieldset disabled={status === 'loading'}>
        <div className="publicCandidateSearchRow">
          <label className="publicCandidateField">
            {he ? 'תפקיד או מילות מפתח' : 'Role or keywords'}
            <input type="search" dir="auto" required maxLength={120}
              placeholder={he ? 'למשל, מנהל מחסן' : 'e.g. Warehouse manager'}
              value={query} onChange={event => { setQuery(event.target.value); clearResults(); }}/>
          </label>
          <button type="button" className="outlineButton publicCandidateFilterButton"
            aria-controls={filtersId} aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
            <UiIcon name="settings" size={18}/>{he ? 'מסננים' : 'Filters'}{filterCount > 0 && <span>{filterCount}</span>}
          </button>
          <button className="gradientButton publicCandidateSubmit"><UiIcon name="search" size={18}/>{he ? 'הצגת מועמדים' : 'See candidates'}</button>
        </div>
        <div id={filtersId} className="publicCandidateFilterPanel" hidden={!filtersOpen}>
          <label className="publicCandidateField">
            {he ? 'אזור עבודה' : 'Work region'}
            <select value={region} onChange={event => { setRegion(event.target.value); clearResults(); }}>
              <option value="">{he ? 'כל האזורים' : 'All regions'}</option>
              {regions.map(option => <option key={option.key} value={option.key}>{option[lang]}</option>)}
            </select>
          </label>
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
      {rows && (rows.length ? <ul className="publicCandidateResults">
        {rows.map((row, index) => {
          const title = roles.find(role => role.id === row.role_code);
          const region = regions.find(region => region.key === row.region_code);
          const band = bands[row.experience_band as keyof typeof bands];
          if (!title || !region) return null;
          return <li key={index}>
            <h3>{withoutNiqqud(title[lang])}</h3>
            <p>{region[lang]}</p>
            {band && row.experience_band !== 'undisclosed' && <p>{band[lang]}</p>}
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

  useEffect(() => {
    let active = true;
    async function read() {
      try {
        const {data, error} = await db!.rpc('my_candidate_public_summary');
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

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!agreed) return;
    setStatus('saving');
    try {
      const {error} = await db!.rpc('publish_my_candidate_public_summary', {...summary, consent_version: '2026-12-07-public-v1'});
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
      <p>{he ? 'אפשר לפרסם בעמוד המעסיקים תקציר שיוצג גם למבקרים ללא חשבון. יוצגו רק התפקיד, אזור העבודה וטווח הניסיון שבחרת.' : 'You can publish a summary on the employers page where visitors without an account can see it. Only your selected role, work region and experience range will be shown.'}</p>
      {status === 'loading' && <p role="status">{he ? 'טוענים את התקציר…' : 'Loading your summary…'}</p>}
      {status === 'unavailable' && <p role="status">{he ? 'פרסום תקציר אינו זמין כרגע.' : 'Publishing a summary is currently unavailable.'}</p>}
      {status !== 'loading' && status !== 'unavailable' && <form onSubmit={publish}>
        <fieldset disabled={status === 'saving'}>
          <RoleAndRegion lang={lang} value={summary} onChange={setSummary}/>
          <label>
            {he ? 'טווח ניסיון' : 'Experience range'}
            <select value={summary.experience_band} onChange={event => setSummary({...summary, experience_band: event.target.value})}>
              {Object.entries(bands).map(([value, label]) => <option key={value} value={value}>{label[lang]}</option>)}
            </select>
          </label>
          <label className="publicSummaryConsent">
            <input type="checkbox" required checked={agreed} onChange={event => setAgreed(event.target.checked)}/>
            <span>{he ? 'אני מסכים לפרסם את התקציר האנונימי בעמוד הציבורי.' : 'I agree to publish this anonymous summary on the public page.'}</span>
          </label>
          <div><button className="gradientButton" disabled={!agreed}>{published ? (he ? 'עדכון התקציר' : 'Update summary') : (he ? 'פרסום התקציר' : 'Publish summary')}</button></div>
        </fieldset>
      </form>}
      {status === 'saved' && <p role="status">{he ? 'התקציר פורסם.' : 'Your summary was published.'}</p>}
      {status === 'error' && <p role="alert">{he ? 'הפרסום לא הצליח. יש לוודא שכתובת המייל מאומתת ולנסות שוב.' : 'Publishing failed. Verify your email and try again.'}</p>}
    </div>
  </section>;
}
