'use client';

import {useEffect,useState} from 'react';
import {db} from '../lib/supabase';

type Language='he'|'en';
type Member={user_id:string;display_name:string;role:string;status:string;manager_id:string|null};
type WorkItem={id:string;kind:'candidate'|'placement'|'application'|'referral'|'task'|'interview';label:string};
type Preview={recipient:string|null;name:string|null;items:WorkItem[]};
type Handover={id:string;former_name:string;created_at:string;items:WorkItem[]};

function WorkList({items,lang}:{items:WorkItem[];lang:Language}){
  const kinds:Record<WorkItem['kind'],[string,string]>={
    candidate:['כרטיסי מועמדים','Candidate cards'],placement:['תהליכי גיוס','Recruitment processes'],
    application:['מועמדויות','Applications'],referral:['הפניות ללקוחות','Client referrals'],
    task:['משימות','Tasks'],interview:['ראיונות','Interviews'],
  };
  if(!items.length)return <p>{lang==='he'?'אין טיפול פתוח להעברה.':'There is no open work to transfer.'}</p>;
  return <div>{Object.entries(kinds).map(([kind,names])=>{
    const matches=items.filter(item=>item.kind===kind);
    return matches.length>0&&<details key={kind} className="orgManagementDisclosure">
      <summary>{names[lang==='he'?0:1]} · {matches.length.toLocaleString(lang==='he'?'he-IL':'en-US')}</summary>
      <ul>{matches.map(item=><li key={item.id}><bdi>{item.label}</bdi></li>)}</ul>
    </details>;
  })}</div>;
}

export function TeamClosureDialog({org,member,lang,onClose,onSaved}:{
  org:string;member:Member;lang:Language;onClose:()=>void;onSaved:()=>void;
}){
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const [preview,setPreview]=useState<Preview|null>(null);
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [confirmed,setConfirmed]=useState(false);
  const [error,setError]=useState('');
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    let current=true;
    setLoading(true);
    setPreview(null);
    setConfirmed(false);
    void db!.rpc('preview_team_closure',{org,member:member.user_id}).then(result=>{
      if(!current)return;
      if(result.error){
        setError(result.error.message==='ACTIVE_REPORTING_MANAGER_REQUIRED'?'manager':'preview');
      }else{
        setPreview(result.data as Preview);
      }
      setLoading(false);
    });
    return()=>{current=false};
  },[org,member.user_id,revision]);

  return <div className="overlay">
    <form className="dialog" role="dialog" aria-modal="true" aria-labelledby="team-closure-title" onSubmit={async event=>{
      event.preventDefault();
      if(!preview||!confirmed||busy)return;
      setBusy(true);
      setError('');
      const result=await db!.rpc('close_team_member',{org,member:member.user_id,expected:preview});
      setBusy(false);
      if(!result.error){
        onSaved();
      }else if(result.error.message==='HANDOVER_PREVIEW_CHANGED'){
        setError('changed');
        setRevision(value=>value+1);
      }else{
        setError('save');
      }
    }}>
      <h3 id="team-closure-title">{t('סגירת גישה קבועה','Permanently close access')}</h3>
      <p><bdi>{member.display_name}</bdi></p>
      {loading&&<p role="status">{t('בודק מה יועבר…','Checking what will transfer…')}</p>}
      {error&&<p role="alert">{
        error==='manager'?t('יש לשייך לרכז מנהל ישיר פעיל לפני הסגירה.','Assign an active reporting manager before closure.'):
        error==='changed'?t('הטיפול השתנה. עברו על הרשימה המעודכנת לפני האישור.','The workload changed. Review the updated list before confirming.'):
        error==='save'?t('הגישה לא נסגרה. נסו שוב.','Access was not closed. Try again.'):
        t('לא ניתן לטעון את פירוט ההעברה.','Unable to load the handover preview.')
      }</p>}
      {preview&&<>
        {preview.recipient?<p>{t('הטיפול הפתוח יועבר אל','Open work will transfer to')} <bdi>{preview.name}</bdi>.</p>:
          <p>{t('כרטיסים אישיים יעברו למאגר הארגון.','Personal cards will move to the organization pool.')}</p>}
        {preview.recipient&&<>
          <WorkList items={preview.items} lang={lang}/>
          <p>{t('כרטיסים אישיים ללא טיפול פתוח יעברו למאגר הארגון.','Personal cards without open work will move to the organization pool.')}</p>
        </>}
        <p>{t('ההיסטוריה, שמות יוצרי הרשומות והמסמכים יישמרו. סגירת הגישה קבועה.','History, original authors and documents will be retained. Closure is permanent.')}</p>
        <label className="taskRow"><input type="checkbox" required checked={confirmed} onChange={event=>setConfirmed(event.target.checked)}/>
          {t('אני מאשר/ת את סגירת הגישה הקבועה','I confirm permanent closure')}
        </label>
      </>}
      <div className="catalogToolbar">
        <button type="submit" disabled={busy||loading||!preview||!confirmed}>{t('סגירה קבועה','Close permanently')}</button>
        <button type="button" disabled={busy} onClick={onClose}>{t('ביטול','Cancel')}</button>
      </div>
    </form>
  </div>;
}

export function TeamHandovers({org,userId,members,lang,revision,onSaved}:{
  org:string;userId:string;members:Member[];lang:Language;revision:number;onSaved:()=>void;
}){
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const [handovers,setHandovers]=useState<Handover[]>([]);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  useEffect(()=>{
    let current=true;
    void db!.rpc('list_team_handovers',{org}).then(result=>{
      if(current)setHandovers(result.error?[]:result.data??[]);
    });
    return()=>{current=false};
  },[org,userId,revision]);
  const recruiters=members.filter(m=>m.manager_id===userId&&m.status==='active'&&m.role==='recruitment_coordinator');
  if(!handovers.length&&!message)return null;
  return <section className="detailPanel">
    <h3>{t('טיפול שהועבר אליי','Work handed over to me')}</h3>
    {message&&<p role="status">{message}</p>}
    {handovers.map(handover=><details key={handover.id} className="orgManagementDisclosure">
      <summary><bdi>{handover.former_name}</bdi> · {new Date(handover.created_at).toLocaleDateString(lang==='he'?'he-IL':'en-US')}</summary>
      <WorkList items={handover.items} lang={lang}/>
      {recruiters.length>0&&<form onSubmit={async event=>{
        event.preventDefault();
        const newOwner=new FormData(event.currentTarget).get('coordinator');
        if(typeof newOwner!=='string'||!newOwner||busy)return;
        setBusy(true);
        setMessage('');
        const result=await db!.rpc('forward_team_handover',{org,handover:handover.id,new_owner:newOwner});
        setBusy(false);
        if(result.error){
          setMessage(t('ההעברה נכשלה. בדקו שהרכז עדיין פעיל בצוות.','Transfer failed. Check that the recruiter is still active on the team.'));
        }else{
          setHandovers(previous=>previous.filter(entry=>entry.id!==handover.id));
          setMessage(t('הטיפול שנותר פתוח הועבר לרכז.','The remaining open work was transferred.'));
          onSaved();
        }
      }}>
        <label>{t('העברה לרכז בצוות','Transfer to a team recruiter')}
          <select name="coordinator" required defaultValue="" disabled={busy}>
            <option value="">{t('בחירת רכז','Choose a recruiter')}</option>
            {recruiters.map(recruiter=><option key={recruiter.user_id} value={recruiter.user_id}>{recruiter.display_name}</option>)}
          </select>
        </label>
        <button disabled={busy}>{t('העברת הטיפול הפתוח','Transfer open work')}</button>
      </form>}
    </details>)}
  </section>;
}
