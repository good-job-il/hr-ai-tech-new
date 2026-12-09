'use client';

import {useEffect,useState} from 'react';
import {db} from '../lib/supabase';
import type {ApplicantSort} from '../lib/recruitment-context';
import type {Language} from './recruitment-workspace-settings';

const labels={
  applicant:['מועמד','Applicant'],
  stage:['שלב בתהליך','Stage'],
  assignee:['אחראי','Assigned to'],
  next_action:['פעולה הבאה','Next action'],
  source:['מקור הגשה','Submission source'],
  received:['תאריך קבלה','Received date'],
} as const;

export type RecruitmentColumn=keyof typeof labels;
export const recruitmentColumns=Object.keys(labels) as RecruitmentColumn[];
export const defaultRecruitmentColumns=recruitmentColumns.filter(column=>column!=='received');
export function recruitmentColumnLabel(column:RecruitmentColumn,lang:Language){
  return labels[column][lang==='he'?0:1];
}

type Preferences={columns:RecruitmentColumn[];stage:string;sortOrder:ApplicantSort};
type SavedView={id:string;name:string;columns:RecruitmentColumn[];stage:string;rank_by_match:boolean;sort_order:ApplicantSort|null};
const viewFields='id,name,columns,stage,rank_by_match,sort_order';

export default function RecruitmentTeamViews({org,lang,canManage,value,onApply,onColumns}:{
  org:string;lang:Language;canManage:boolean;value:Preferences;onApply:(value:Preferences)=>void;
  onColumns:(columns:RecruitmentColumn[])=>void;
}){
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const [views,setViews]=useState<SavedView[]>([]);
  const [name,setName]=useState('');
  const [selected,setSelected]=useState('');
  const [loaded,setLoaded]=useState(false);
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState<'load'|'save'|'duplicate'|'saved'|'removed'|''>('');

  useEffect(()=>{
    if(!db)return;
    const controller=new AbortController();
    void db.from('recruitment_team_views').select(viewFields)
      .eq('organization_id',org).order('name').abortSignal(controller.signal).then(result=>{
        if(controller.signal.aborted)return;
        if(result.error)setStatus('load');
        else {setViews(result.data as SavedView[]);setLoaded(true);}
      });
    return()=>controller.abort();
  },[org]);

  function select(id:string){
    const saved=views.find(view=>view.id===id);
    setSelected(id);
    setName(saved?.name??'');
    setStatus('');
    onApply(saved?{
      columns:recruitmentColumns.filter(column=>saved.columns.includes(column)),
      stage:saved.stage,sortOrder:saved.sort_order??(saved.rank_by_match?'match':'newest'),
    }:{columns:defaultRecruitmentColumns,stage:'',sortOrder:'match'});
  }

  async function save(){
    if(!db||!canManage||!name.trim()||busy)return;
    setBusy(true);
    setStatus('');
    const fields={name:name.trim(),columns:value.columns,stage:value.stage,rank_by_match:value.sortOrder==='match',sort_order:value.sortOrder};
    try {
      const records=db.from('recruitment_team_views');
      const result=await (selected?records.update(fields).eq('organization_id',org).eq('id',selected)
        :records.insert({...fields,organization_id:org})).select(viewFields).single();
      if(result.error){setStatus(result.error.code==='23505'?'duplicate':'save');return;}
      const saved=result.data as SavedView;
      setViews(previous=>[...previous.filter(view=>view.id!==saved.id),saved].sort((a,b)=>a.name.localeCompare(b.name)));
      setSelected(saved.id);
      setStatus('saved');
    } catch {setStatus('save');}
    finally {setBusy(false);}
  }

  async function remove(){
    if(!db||!canManage||!selected||busy)return;
    setBusy(true);
    try {
      const result=await db.from('recruitment_team_views').delete().eq('organization_id',org).eq('id',selected).select('id').single();
      if(result.error){setStatus('save');return;}
      setViews(previous=>previous.filter(view=>view.id!==selected));
      select('');
      setStatus('removed');
    } catch {setStatus('save');}
    finally {setBusy(false);}
  }

  const messages={
    load:t('תצוגות הצוות לא נטענו.','Team views could not be loaded.'),
    save:t('לא ניתן לשמור את השינוי.','Unable to save the change.'),
    duplicate:t('כבר קיימת תצוגה בשם הזה.','A view with this name already exists.'),
    saved:t('התצוגה נשמרה לצוות.','The team view was saved.'),
    removed:t('התצוגה הוסרה.','The view was removed.'),
  };

  return <details className="detailPanel recruitmentTeamViews">
    <summary>{t('תצוגות צוות ועמודות','Team views and columns')}</summary>
    <label>{t('תצוגה שמורה','Saved view')}
      <select value={selected} disabled={busy} onChange={event=>select(event.target.value)}>
        <option value="" disabled>{t('בחירת תצוגה','Choose a view')}</option>
        <option value="default">{t('ברירת מחדל','Default view')}</option>
        {views.map(view=><option key={view.id} value={view.id}>{view.name}</option>)}
      </select>
    </label>
    <fieldset>
      <legend>{t('עמודות ברשימה','List columns')}</legend>
      {recruitmentColumns.filter(column=>column!=='applicant').map(column=><label key={column}>
        <input type="checkbox" checked={value.columns.includes(column)}
          onChange={event=>onColumns(recruitmentColumns.filter(key=>key===column?event.target.checked:value.columns.includes(key)))}/>
        {recruitmentColumnLabel(column,lang)}
      </label>)}
    </fieldset>
    {canManage&&loaded&&<form onSubmit={event=>{event.preventDefault();void save();}}>
      <label>{t('שם תצוגת הצוות','Team view name')}
        <input value={name} onChange={event=>setName(event.target.value)} maxLength={80} required dir="auto"/>
      </label>
      <div className="recruitmentSettingsActions">
        <button disabled={busy}>{selected?t('עדכון תצוגת צוות','Update team view'):t('שמירה לצוות','Save for team')}</button>
        {selected&&<button type="button" disabled={busy} onClick={()=>{setSelected('');setName('');setStatus('');}}>{t('שמירה כתצוגה חדשה','Save as a new view')}</button>}
        {selected&&<button type="button" disabled={busy} onClick={()=>void remove()}>{t('הסרת תצוגה שמורה','Remove saved view')}</button>}
      </div>
    </form>}
    {status&&<p role="status">{messages[status]}</p>}
  </details>;
}
