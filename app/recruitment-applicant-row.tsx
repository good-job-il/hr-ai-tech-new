'use client';

import {useState,type FormEvent,type ReactNode} from 'react';
import {db} from '../lib/supabase';
import {withoutNiqqud} from '../lib/hebrew-text.mjs';
import type {Application} from './models';
import {statusText} from './models';
import {fieldLabel,stageName,type Language,type WorkflowConfig} from './recruitment-workspace-settings';
import {recruitmentColumnLabel,type RecruitmentColumn} from './recruitment-team-views';

export type Followup={
  record_id:string;manual:boolean;coordinator:string|null;next_action:string;due_date:string|null;field_values:Record<string,string>;revision:string;
};
export type Handler={user_id:string;display_name:string;role:string;status:string};

export default function RecruitmentApplicantRow({application:a,name,source,lang,columns,config,followup,handlers,canEdit,canAssign,extra,onOpen,onMove,onSaved}:{
  application:Application;name:string;source:string;lang:Language;config:WorkflowConfig|null|undefined;followup?:Followup;
  columns:RecruitmentColumn[];
  handlers:Handler[];canEdit:boolean;canAssign:boolean;extra:ReactNode;onOpen:()=>void;
  onMove:(stage:string)=>Promise<'saved'|'required'|'error'>;onSaved:()=>Promise<void>;
}) {
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const [busy,setBusy]=useState(false);
  const [editor,setEditor]=useState(false);
  const [pendingStage,setPendingStage]=useState('');
  const [message,setMessage]=useState('');
  const coordinator=(a.manual?followup?.coordinator:a.handler_id)??'';
  const coordinatorName=handlers.find(handler=>handler.user_id===coordinator)?.display_name;
  const canUpdate=canEdit&&a.status!=='withdrawn';
  const canUpdateFollowup=canUpdate&&!!config;
  const updateStage=async(stage:string)=>{
    const result=await onMove(stage);
    if(result==='required'){
      setPendingStage(stage);
      setEditor(true);
      setMessage(t('יש למלא את שדות החובה כדי לעבור שלב','Complete the required fields to move to this stage'));
    } else {
      setPendingStage('');
      setMessage(result==='saved'?t('השלב עודכן','Stage updated'):t('שינוי השלב נכשל','Unable to change stage'));
    }
  };

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!db||!canUpdateFollowup||!config||busy)return;
    const values=new FormData(event.currentTarget);
    const newCoordinator=String(values.get('coordinator')??coordinator);
    const fieldValues=Object.fromEntries(config.fields.map(field=>[field.id,String(values.get(field.id)??'').trim()]));
    setBusy(true);
    setMessage('');
    try {
      const result=await db.rpc('save_recruitment_followup',{
        record_id:a.id,manual:!!a.manual,next_action:String(values.get('next')??'').trim(),
        due_date:values.get('due')||null,field_values:fieldValues,
        coordinator:newCoordinator||null,update_coordinator:canAssign&&newCoordinator!==coordinator,
        previous_revision:followup?.revision??null,expected_stage:a.status,target_stage:pendingStage||null,
      });
      if(result.error)throw result.error;
      setMessage(pendingStage?t('הפרטים והשלב עודכנו','Details and stage updated'):t('הפרטים נשמרו','Details saved'));
      setPendingStage('');
      setEditor(false);
      await onSaved();
    } catch {
      setMessage(t('העדכון לא נשמר או שלא ניתן לרענן את הרשימה. נסו לטעון מחדש.','The update could not be saved or the list could not be refreshed. Try reloading.'));
    } finally {setBusy(false);}
  }

  const cells:Record<RecruitmentColumn,ReactNode>={
      applicant:<><button type="button" className="recruitmentApplicantName" onClick={onOpen}><bdi>{name}</bdi></button>{extra}</>,
      stage:canUpdate
        ? <select aria-label={t('שלב בתהליך','Stage')+' · '+name} value={a.status} disabled={busy} onChange={async e=>{
          const stage=e.target.value;
          setBusy(true);
          setMessage('');
          try {await updateStage(stage);} finally {setBusy(false);}
        }}>
          {Object.keys(statusText).map(stage=><option key={stage} value={stage}>{stageName(stage,lang,config)}</option>)}
        </select>
        : <span className="badge">{stageName(a.status,lang,config)}</span>,
      assignee:<bdi>{coordinatorName??(coordinator?t('אחראי משויך','Assigned'):t('ללא שיוך','Unassigned'))}</bdi>,
      next_action:<>
        <bdi>{withoutNiqqud(followup?.next_action)||'—'}</bdi>
        {followup?.due_date&&<small className="muted">{new Date(followup.due_date+'T12:00:00').toLocaleDateString(lang==='he'?'he-IL':'en-GB')}</small>}
        {canUpdateFollowup&&<button type="button" className="recruitmentEditFollowup" aria-expanded={editor} onClick={()=>{setEditor(!editor);setPendingStage('');setMessage('');}}>{t('עריכה','Edit')}</button>}
      </>,
      source:<bdi>{source}</bdi>,
      received:<time dateTime={a.created_at}>{new Date(a.created_at).toLocaleDateString(lang==='he'?'he-IL':'en-GB',{timeZone:'Asia/Jerusalem'})}</time>,
  };
  return <>
    <tr className="recruitmentApplicant">
      {columns.map(column=><td key={column} data-label={recruitmentColumnLabel(column,lang)}>{cells[column]}</td>)}
    </tr>
    {(editor&&canUpdateFollowup||message)&&<tr className="recruitmentApplicantDetails"><td colSpan={columns.length}>
      {message&&<p role="status">{message}</p>}
      {editor&&canUpdateFollowup&&<form onSubmit={save}>
        <div className="recruitmentSettingsGrid">
          {canAssign&&<label>{t('אחראי','Assigned to')}<select name="coordinator" defaultValue={coordinator} disabled={busy}>
            <option value="" disabled={!a.manual}>{t('ללא שיוך','Unassigned')}</option>
            {coordinator&&!coordinatorName&&<option value={coordinator}>{t('אחראי משויך','Assigned')}</option>}
            {handlers.map(handler=><option key={handler.user_id} value={handler.user_id}>{handler.display_name}</option>)}
          </select></label>}
          <label>{t('פעולה הבאה','Next action')}<input name="next" dir="auto" maxLength={240} defaultValue={followup?.next_action??''} disabled={busy}/></label>
          <label>{t('מועד יעד','Due date')}<input name="due" type="date" defaultValue={followup?.due_date??''} disabled={busy}/></label>
          {config.fields.map(field=><label key={field.id}>{fieldLabel(field,lang)}{pendingStage&&field.required_stage===pendingStage?' *':''}
            <input name={field.id} dir="auto" maxLength={500} defaultValue={followup?.field_values[field.id]??''} required={!!pendingStage&&field.required_stage===pendingStage} disabled={busy}/>
          </label>)}
        </div>
        <div className="recruitmentSettingsActions">
          <button className="gradientButton" disabled={busy}>{pendingStage?t('שמירה ומעבר שלב','Save and move stage'):t('שמירת פרטים','Save details')}</button>
          <button type="button" disabled={busy} onClick={()=>{setEditor(false);setPendingStage('');setMessage('');}}>{t('ביטול','Cancel')}</button>
        </div>
      </form>}
    </td></tr>}
  </>;
}
