'use client';

import {useEffect,useState} from 'react';
import {db} from '../lib/supabase';
import {displayJobTitle} from '../lib/hebrew-text.mjs';
import {statusText} from './models';
import './recruitment-work.css';

export type Language='he'|'en';
export type RecruitmentField={id:string;label_he:string;label_en:string;required_stage:string};
export type WorkflowConfig={stage_names:Record<Language,Record<string,string>>;fields:RecruitmentField[]};
export const fieldLabel=(field:RecruitmentField,lang:Language)=>displayJobTitle(lang==='he'?field.label_he||field.label_en:field.label_en||field.label_he);
export const stageName=(status:string,lang:Language,config?:WorkflowConfig|null)=>
  displayJobTitle(config?.stage_names[lang]?.[status])||statusText[status]?.[lang==='he'?0:1]||status;

export function useWorkflowConfig(org:string) {
  const [state,setState]=useState<{org:string;config:WorkflowConfig|null;error:boolean}>();
  const [reload,setReload]=useState(0);
  useEffect(()=>{
    if(!org||!db)return;
    const abort=new AbortController();
    void db.rpc('recruitment_workspace_config',{org}).abortSignal(abort.signal).then(result=>{
      if(!abort.signal.aborted)setState({org,config:result.data,error:!!result.error});
    });
    return ()=>abort.abort();
  },[org,reload]);
  const current=state?.org===org?state:undefined;
  return {config:current?.config,error:current?.error,refresh:()=>{setState(undefined);setReload(n=>n+1);},
    replace:(config:WorkflowConfig)=>setState({org,config,error:false})};
}

export default function RecruitmentWorkspaceSettings({org,lang}:{org:string;lang:Language}) {
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const {config,error,refresh,replace}=useWorkflowConfig(org);
  const [tab,setTab]=useState<'stages'|'fields'>('stages');
  const [draft,setDraft]=useState<RecruitmentField[]|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [saveFailed,setSaveFailed]=useState(false);

  async function save(names:Record<string,string>,fields:RecruitmentField[]) {
    if(!db||!config||busy)return false;
    setBusy(true);
    setMessage('');
    setSaveFailed(false);
    try {
      const result=await db.rpc('save_recruitment_workspace_config',{org,language_code:lang,names,field_definitions:fields,previous:config});
      if(result.error||!result.data)throw result.error;
      replace(result.data);
      setMessage(t('הגדרות הגיוס נשמרו','Recruitment settings saved'));
      return true;
    } catch {
      setSaveFailed(true);
      setMessage(t('השמירה לא הצליחה. במקרה של שינוי מקביל, טענו מחדש.','Settings could not be saved. Reload if another administrator made changes.'));
      return false;
    } finally {setBusy(false);}
  }

  if(!config)return <section className="detailPanel">{error
    ? <div role="alert">{t('הגדרות הגיוס לא נטענו','Recruitment settings did not load')} <button onClick={refresh}>{t('ניסיון נוסף','Retry')}</button></div>
    : <p role="status">{t('טוען הגדרות גיוס…','Loading recruitment settings…')}</p>}</section>;

  const fields=draft??config.fields;
  const editField=(id:string,change:Partial<RecruitmentField>)=>setDraft(fields.map(field=>field.id===id?{...field,...change}:field));
  return <section className="detailPanel recruitmentWorkflowSettings">
    <div className="orgViewTabs" aria-label={t('הגדרות גיוס','Recruitment settings')}>
      <button type="button" aria-pressed={tab==='stages'} onClick={()=>setTab('stages')}>{t('שמות השלבים','Stage names')}</button>
      <button type="button" aria-pressed={tab==='fields'} onClick={()=>setTab('fields')}>{t('שדות מותאמים','Custom fields')}</button>
    </div>
    {tab==='stages'?<form key={lang+JSON.stringify(config.stage_names[lang])} onSubmit={event=>{
      event.preventDefault();
      const data=new FormData(event.currentTarget);
      const names=Object.fromEntries(Object.keys(statusText).flatMap(key=>{
        const label=displayJobTitle(data.get(key));
        return label&&label!==statusText[key][lang==='he'?0:1]?[[key,label]]:[];
      }));
      void save(names,config.fields);
    }}>
      <p className="muted">{t('השמות נשמרים לשפת הממשק הנוכחית. השאירו שדה ריק כדי לשחזר את שם ברירת המחדל.','Names are saved for the current language. Leave a field blank to restore its default name.')}</p>
      <div className="recruitmentSettingsGrid">{Object.entries(statusText).map(([status,labels])=><label key={status}>
        {labels[lang==='he'?0:1]}
        <input name={status} dir="auto" maxLength={80} defaultValue={config.stage_names[lang][status]??''} placeholder={labels[lang==='he'?0:1]} disabled={busy}/>
      </label>)}</div>
      <button className="gradientButton" disabled={busy}>{t('שמירת שמות השלבים','Save stage names')}</button>
    </form>:<form onSubmit={async event=>{
      event.preventDefault();
      const cleaned=fields.map(field=>({...field,label_he:displayJobTitle(field.label_he),label_en:displayJobTitle(field.label_en)}));
      if(cleaned.some(field=>!field.label_he&&!field.label_en)){setMessage(t('לכל שדה נדרש שם אחד לפחות','Each field needs at least one label'));return;}
      if(await save(config.stage_names[lang],cleaned))setDraft(null);
    }}>
      {fields.map((field,index)=><fieldset key={field.id}>
        <legend>{fieldLabel(field,lang)||t('שדה חדש','New field')}</legend>
        <div className="recruitmentSettingsGrid">
          <label>{t('שם בעברית','Hebrew label')}<input dir="rtl" maxLength={80} value={field.label_he} disabled={busy} onChange={e=>editField(field.id,{label_he:e.target.value})}/></label>
          <label>{t('שם באנגלית','English label')}<input dir="ltr" maxLength={80} value={field.label_en} disabled={busy} onChange={e=>editField(field.id,{label_en:e.target.value})}/></label>
          <label>{t('חובה בעת מעבר לשלב','Required when moving to stage')}<select value={field.required_stage} disabled={busy} onChange={e=>editField(field.id,{required_stage:e.target.value})}>
            <option value="">{t('שדה רשות','Optional')}</option>
            {Object.keys(statusText).filter(stage=>stage!=='withdrawn').map(stage=><option key={stage} value={stage}>{stageName(stage,lang,config)}</option>)}
          </select></label>
        </div>
        {index>=config.fields.length&&<button type="button" disabled={busy} onClick={()=>setDraft(fields.filter(item=>item.id!==field.id))}>{t('ביטול השדה החדש','Remove unsaved field')}</button>}
      </fieldset>)}
      <div className="recruitmentSettingsActions">
        <button type="button" disabled={busy||fields.length>=20} onClick={()=>setDraft([...fields,{id:crypto.randomUUID(),label_he:'',label_en:'',required_stage:''}])}>{t('הוספת שדה','Add field')}</button>
        <button className="gradientButton" disabled={busy||!draft}>{t('שמירת השדות','Save fields')}</button>
      </div>
    </form>}
    {message&&<p role="status"><span>{message}</span> {saveFailed&&<button type="button" disabled={busy} onClick={()=>{setDraft(null);setMessage('');setSaveFailed(false);refresh();}}>{t('טעינה מחדש','Reload')}</button>}</p>}
  </section>;
}
