'use client';

import {useEffect, useRef, useState} from 'react';
import {db} from '../lib/supabase';

type ArchivedCandidate = {id:string; full_name:string; archived_at:string};
type Language = 'he'|'en';
export type ArchiveSelection = {id:string; full_name:string};

export function CandidateDeleteDialog({candidates,lang,busy,error,onCancel,onConfirm}:{
  candidates:ArchiveSelection[]; lang:Language; busy:boolean; error:string; onCancel:()=>void; onConfirm:()=>void;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const t=(he:string,en:string)=>lang==='he'?he:en;
  useEffect(()=>{dialog.current?.showModal()},[]);
  return <dialog className="candidateDeleteDialog" ref={dialog} aria-labelledby="candidate-delete-title"
    onCancel={event=>{event.preventDefault();if(!busy)onCancel()}}>
    <h2 id="candidate-delete-title">{candidates.length===1?t('מחיקת מועמד','Delete candidate'):t('מחיקת מועמדים','Delete candidates')}</h2>
    <p>{t('הכרטיסים יועברו לארכיון. ניתן לשחזר אותם משם.','The selected records will move to the archive, where you can restore them.')}</p>
    <ul>{candidates.map(candidate=><li key={candidate.id}><bdi>{candidate.full_name}</bdi></li>)}</ul>
    {error&&<p role="alert">{error}</p>}
    <div className="orgToolbar">
      <button type="button" autoFocus disabled={busy} onClick={onCancel}>{t('ביטול','Cancel')}</button>
      <button type="button" className="candidateDeleteButton" disabled={busy} onClick={onConfirm}>
        {busy?t('מעבירים לארכיון…','Moving to archive…'):t('העברה לארכיון','Move to archive')}
      </button>
    </div>
  </dialog>;
}

export default function CandidateArchive({org,lang,onRestored}:{org:string;lang:Language;onRestored:()=>void}){
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const [rows,setRows]=useState<ArchivedCandidate[]>([]);
  const [page,setPage]=useState(0);
  const [revision,refresh]=useState(0);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  useEffect(()=>{
    let current=true;
    setLoading(true);
    setError('');
    void db!.rpc('organization_candidate_archive',{org,page_number:page}).then(result=>{
      if(!current)return;
      setRows(result.error?[]:result.data??[]);
      setError(result.error?t('טעינת הארכיון נכשלה.','Could not load the archive.'):'');
      setLoading(false);
    });
    return ()=>{current=false};
  },[org,page,revision,lang]);

  async function restore(candidate:ArchivedCandidate){
    if(busy)return;
    setBusy(candidate.id);
    setError('');
    setNotice('');
    try{
      const result=await db!.rpc('set_organization_candidate_archived',{org,candidate_ids:[candidate.id],archive:false});
      if(result.error)throw result.error;
      setNotice(t('כרטיס המועמד הוחזר למאגר.','Candidate restored to the pool.'));
      if(rows.length===1&&page>0)setPage(page-1);
      else refresh(value=>value+1);
      onRestored();
    }catch{
      setError(t('שחזור המועמד נכשל. נסו שוב.','Could not restore the candidate. Try again.'));
    }finally{setBusy('');}
  }

  return <section className="detailPanel" aria-busy={loading}>
    <h2>{t('ארכיון מועמדים','Candidate archive')}</h2>
    {error&&<p role="alert">{error}</p>}
    {notice&&<p role="status">{notice}</p>}
    {loading?<p role="status">{t('טוענים את הארכיון…','Loading archive…')}</p>:rows.slice(0,50).map(candidate=>
      <div className="dataRow" key={candidate.id}>
        <bdi>{candidate.full_name}</bdi>
        <time dateTime={candidate.archived_at}>{new Date(candidate.archived_at).toLocaleDateString(lang==='he'?'he-IL':'en-GB')}</time>
        <button type="button" disabled={!!busy} onClick={()=>void restore(candidate)}>{t('שחזור למאגר','Restore to pool')}</button>
      </div>)}
    {!loading&&!error&&!rows.length&&<p>{t('אין מועמדים בארכיון.','The archive is empty.')}</p>}
    {(page>0||rows.length>50)&&<div className="orgPagination">
      <button type="button" disabled={loading||!!busy||page===0} onClick={()=>setPage(page-1)}>{t('הקודם','Previous')}</button>
      <button type="button" disabled={loading||!!busy||rows.length<=50} onClick={()=>setPage(page+1)}>{t('הבא','Next')}</button>
    </div>}
  </section>;
}
