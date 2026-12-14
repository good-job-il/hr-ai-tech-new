'use client';

import {candidateColumns,type CandidateColumn,type CandidatePoolSort} from './candidate-column-settings';
import type {PoolAction} from './candidate-pool-actions';
import UiIcon from './ui-icon';
import './candidate-pool-workflow.css';

export type PoolCandidate = {
  id:string;owner_id:string;full_name:string;email:string;phone?:string;visibility:string;
  created_at:string;updated_at?:string;source_updated_at?:string;headline?:string;city?:string;
  experience_years?:number;experience?:string;previous_roles?:string;skills?:string;
  current_company?:string;previous_companies?:string;
};
export type PoolSort={key:CandidatePoolSort;direction:'asc'|'desc'};
type Lang='he'|'en';
type Display='compact'|'detailed';

export function candidateEvidence(candidate:PoolCandidate, filters:Record<string,string>){
  const fields=[
    [filters.experience_query,candidate.experience],
    [filters.previous_role||filters.job_title,candidate.previous_roles],
    [filters.job_title,candidate.headline],
    [filters.company,filters.company_scope==='current'?candidate.current_company:
      filters.company_scope==='previous'?candidate.previous_companies:[candidate.current_company,candidate.previous_companies].filter(Boolean).join(' · ')],
    [filters.skill,candidate.skills],
  ];
  for(const [term,value] of fields){
    if(!term?.trim()||!value)continue;
    const search = term.trim();
    const index=value.toLocaleLowerCase().indexOf(search.toLocaleLowerCase());
    if(index<0)continue;
    const start=Math.max(0,index-65), end=Math.min(value.length,index+search.length+90);
    return {before:(start?'…':'')+value.slice(start,index),match:value.slice(index,index+search.length),after:value.slice(index+search.length,end)+(end<value.length?'…':'')};
  }
  return null;
}

export function CandidatePoolToolbar({lang,total,page,size,display,sort,hasJobRole,selectedPeriod,onSize,onDisplay,onSort,onDate}:{
  lang:Lang;total:number|null;page:number;size:20|50;display:Display;sort:PoolSort;hasJobRole:boolean;selectedPeriod:0|7|30|null;
  onSize:(size:20|50)=>void;onDisplay:(value:Display)=>void;onSort:(value:PoolSort)=>void;onDate:(days:0|7|30)=>void;
}){
  const he=lang==='he',t=(a:string,b:string)=>he?a:b, fmt=new Intl.NumberFormat(he?'he-IL':'en-US');
  const sorts: Array<[CandidatePoolSort,string,string]>=[
    ['relevance','התאמה לתפקיד שבחיפוש','Relevance to the searched role'],
    ['source_updated_at','עדכון קורות החיים במקור','Resume updated at source'],
    ['salary','ציפיית שכר','Salary expectation'],
    ...candidateColumns.map(([key,a,b]):[CandidateColumn,string,string]=>[key,a,b]),
  ];
  return <div className="candidatePoolToolbar">
    <div className="candidatePoolToolbarMain">
      <p className="candidatePoolResultCount" role="status">{total===null?t('טוען תוצאות…','Loading results…'):
        total===0?t('0 תוצאות','0 results'):
        <><bdi dir="ltr">{fmt.format(page*size+1)}–{fmt.format(Math.min(total,(page+1)*size))}</bdi> {t('מתוך','of')} <bdi>{fmt.format(total)}</bdi> {t('תוצאות','results')}</>}</p>
      <div className="candidatePoolControls">
        <label>{t('מיון','Sort')}<select value={sort.key} onChange={e=>{
        const key=e.target.value as CandidatePoolSort;
        onSort({key,direction:['source_updated_at','updated_at','created_at','relevance'].includes(key)?'desc':'asc'});
        }}>{sorts.map(([key,a,b])=><option key={key} value={key} disabled={key==='relevance'&&!hasJobRole}>{key==='relevance'&&!hasJobRole?t('התאמה (נדרש תפקיד)','Relevance (requires a role)'):t(a,b)}</option>)}</select></label>
        <button className="candidatePoolDirection" type="button" onClick={()=>onSort({...sort,direction:sort.direction==='asc'?'desc':'asc'})}>
          <span aria-hidden="true">{sort.direction==='asc'?'↑':'↓'}</span> {sort.direction==='asc'?t('סדר עולה','Ascending'):t('סדר יורד','Descending')}
        </button>
        <label>{t('תצוגה','Display')}<select value={display} onChange={e=>onDisplay(e.target.value==='detailed'?'detailed':'compact')}>
          <option value="compact">{t('קומפקטית','Compact')}</option><option value="detailed">{t('מפורטת','Detailed')}</option>
        </select></label>
        <label>{t('תוצאות לעמוד','Results per page')}<select value={size} onChange={e=>onSize(e.target.value==='50'?50:20)}><option>20</option><option>50</option></select></label>
      </div>
    </div>
    <div className="candidatePoolDateRow">
      <span>{t('עדכון קורות החיים במקור','Resume updated at source')}</span>
      <div className="candidatePoolDateChoices" role="group" aria-label={t('עדכון קורות החיים במקור','Resume updated at source')}>
        {([[0,'כל התקופות','All time'],[7,'7 ימים','7 days'],[30,'30 יום','30 days']] as const).map(([days,heLabel,enLabel])=>
          <button key={days} type="button" aria-pressed={selectedPeriod===days} onClick={()=>onDate(days)}>{t(heLabel,enLabel)}</button>)}
      </div>
      {selectedPeriod===null&&<small>{t('טווח מותאם','Custom range')}</small>}
    </div>
  </div>;
}

export function CandidateMatch({candidate,filters}:{candidate:PoolCandidate;filters:Record<string,string>}){
  const evidence=candidateEvidence(candidate,filters);
  return evidence&&<p className="candidatePoolEvidence" dir="auto">{evidence.before}<mark>{evidence.match}</mark>{evidence.after}</p>;
}

export function CandidatePoolRowActions({candidate,lang,canWrite,canReview,notes,onAction,onPreview,onDelete,contextual=false}:{
  candidate:PoolCandidate;lang:Lang;canWrite:boolean;canReview:boolean;notes?:number;contextual?:boolean;
  onAction:(type:PoolAction,candidate:PoolCandidate)=>void;onPreview:(candidate:PoolCandidate)=>void;onDelete?:()=>void;
}){
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const actions=<>
    <button type="button" onClick={()=>onAction('save',candidate)}>{t('שמירה לרשימה','Save to list')}</button>
    {canWrite&&<button type="button" onClick={()=>onAction('note',candidate)}>{t('הערה פנימית','Internal note')}{notes?(' · '+notes):''}</button>}
    {canReview&&<button type="button" onClick={()=>onAction('review',candidate)}>{t('העברה לבדיקה','Request review')}</button>}
    {onDelete&&<button type="button" className="candidateDeleteButton" onClick={onDelete}>{t('מחיקת מועמד','Delete candidate')}</button>}
  </>;
  return <div className={contextual?'candidatePoolRowActions candidatePoolContextualActions':'candidatePoolRowActions'}>
    <button type="button" onClick={()=>onPreview(candidate)}>{t('תצוגה מהירה','Quick preview')}</button>
    {contextual?actions:<details className="candidatePoolMoreActions">
      <summary>{t('פעולות נוספות','More actions')}<UiIcon name="chevron-down" size={14}/></summary>
      <div onClick={event=>{
        if(event.target instanceof Element && event.target.closest('button')){
          const details=event.currentTarget.closest('details');
          if(details){details.open=false;details.querySelector('summary')?.focus();}
        }
      }}>{actions}</div>
    </details>}
  </div>;
}

export function CandidatePoolDetail({candidate,lang,filters,compact,onOpen,children}:{
  candidate:PoolCandidate;lang:Lang;filters:Record<string,string>;compact:boolean;onOpen:()=>void;children:React.ReactNode;
}){
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const date=(value:string)=>new Date(value.slice(0,10)+'T12:00:00Z').toLocaleDateString(lang==='he'?'he-IL':'en-GB',{timeZone:'Asia/Jerusalem'});
  return <article className={compact?'candidatePoolCompactCard':'detailPanel candidatePoolDetailedCard'}>
    <button type="button" className="candidateNameButton" onClick={onOpen}><UiIcon name="person"/><b dir="auto">{candidate.full_name}</b></button>
    {!compact&&<>{candidate.headline&&<p dir="auto">{candidate.headline}</p>}
    <div className="candidatePoolMetadata">
      {candidate.city&&<span dir="auto">{candidate.city}</span>}
      {candidate.experience_years!=null&&<span>{candidate.experience_years} {t('שנות ניסיון','years of experience')}</span>}
      {candidate.source_updated_at&&<span>{t('עדכון במקור','Updated at source')} · {date(candidate.source_updated_at)}</span>}
      {candidate.created_at&&<span>{t('נוסף למאגר','Added to pool')} · {date(candidate.created_at)}</span>}
    </div>
    <CandidateMatch candidate={candidate} filters={filters}/>
    </>}
    {children}
  </article>;
}
