'use client';

import {useEffect,useState} from 'react';
import {db} from '../lib/supabase';

export type RolePreferences={primary_role:string;additional_roles:string[]};
const changed='hh-role-preferences-updated';

export async function loadRolePreferences(){
  const result=await db!.from('candidate_preferred_roles').select('primary_role,additional_roles').maybeSingle();
  if(result.error)throw result.error;
  return result.data as RolePreferences|null;
}

export function useRolePreferences(userId?:string){
  const [state,setState]=useState<{userId:string;data:RolePreferences|null}>();
  useEffect(()=>{
    if(!userId||!db)return;
    let generation=0;
    async function load(){
      const version=++generation;
      try{
        const data=await loadRolePreferences();
        if(version===generation)setState({userId:userId!,data});
      }catch{}
    }
    void load();
    window.addEventListener(changed,load);
    return()=>{generation++;window.removeEventListener(changed,load)};
  },[userId]);
  return state?.userId===userId?state?.data:undefined;
}

export default function CandidateRolePreferences({userId,lang}:{userId:string;lang:'he'|'en'}){
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false);
  const [primary,setPrimary]=useState('');
  const [additional,setAdditional]=useState('');
  const [message,setMessage]=useState('');
  const tr=(he:string,en:string)=>lang==='he'?he:en;
  useEffect(()=>{
    let active=true;
    setReady(false);
    setMessage('');
    loadRolePreferences().then(data=>{
      if(!active)return;
      setPrimary(data?.primary_role??'');
      setAdditional(data?.additional_roles.join('\n')??'');
      setReady(true);
    }).catch(()=>{if(active)setMessage(lang==='he'?'לא ניתן לטעון תפקידים.':'Could not load roles.')});
    return()=>{active=false};
  },[userId,lang]);
  return <form className="panel" onSubmit={async event=>{
    event.preventDefault();
    if(!ready||busy)return;
    const main=primary.trim();
    const roles=new Map<string,string>();
    for(const line of additional.split('\n')){
      const role=line.trim();
      if(role&&role.toLowerCase()!==main.toLowerCase())roles.set(role.toLowerCase(),role);
    }
    const list=[...roles.values()];
    if(list.length>10||list.some(role=>role.length>120)){
      setMessage(tr('אפשר לשמור עד 10 תפקידים נוספים, עד 120 תווים לתפקיד.','Enter up to 10 additional roles, up to 120 characters each.'));
      return;
    }
    setBusy(true);
    try{
      const result=await db!.from('candidate_preferred_roles').upsert({user_id:userId,primary_role:main,additional_roles:list});
      if(result.error)throw result.error;
      setPrimary(main);setAdditional(list.join('\n'));setMessage(tr('התפקידים נשמרו.','Roles saved.'));
      window.dispatchEvent(new Event(changed));
    }catch{setMessage(tr('לא ניתן לשמור את התפקידים. יש לוודא שהפרופיל נשמר ולנסות שוב.','Could not save roles. Save your profile and try again.'))}
    finally{setBusy(false)}
  }}>
    <h2>{tr('תפקידים מבוקשים','Preferred roles')}</h2>
    <label>{tr('תפקיד מוביל','Primary role')}<input value={primary} disabled={!ready||busy} onChange={e=>setPrimary(e.target.value)} maxLength={120}/></label>
    <label>{tr('תפקידים נוספים, אחד בכל שורה','Additional roles, one per line')}<textarea value={additional} disabled={!ready||busy} onChange={e=>setAdditional(e.target.value)} rows={3} maxLength={1210}/></label>
    <button type="submit" disabled={!ready||busy}>{tr('שמירת תפקידים','Save roles')}</button>
    {message&&<p role="status">{message}</p>}
  </form>;
}
