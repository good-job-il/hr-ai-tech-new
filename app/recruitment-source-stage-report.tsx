'use client';

import {useEffect,useState} from 'react';
import {db} from '../lib/supabase';
import {statusText} from './models';
import {stageName,useWorkflowConfig,type Language} from './recruitment-workspace-settings';
import './recruitment-work.css';

type Bucket={source_kind:'website'|'pool'|'unknown'|'recorded';source_name:string;stage:string;total:number};
type LoadResult={key:string;rows:Bucket[]|null};

export default function RecruitmentSourceStageReport({org,job,lang}:{org:string;job:string;lang:Language}){
  const t=(he:string,en:string)=>lang==='he'?he:en;
  const {config}=useWorkflowConfig(org);
  const [retry,setRetry]=useState(0);
  const [result,setResult]=useState<LoadResult>();
  const [stage,setStage]=useState('');
  const [source,setSource]=useState('');
  const key=JSON.stringify([org,job,retry]);
  const rows=result?.key===key?result.rows:undefined;
  useEffect(()=>{
    if(!db)return;
    const controller=new AbortController();
    void db.rpc('recruitment_source_stage_report',{org,job:job||null}).abortSignal(controller.signal).then(response=>{
      if(!controller.signal.aborted)setResult({key,rows:response.error?null:response.data});
    },()=>{
      if(!controller.signal.aborted)setResult({key,rows:null});
    });
    return()=>controller.abort();
  },[key,org,job]);

  function sourceLabel(row:Bucket){
    if(row.source_kind==='recorded')return row.source_name;
    return {
      website:t('הגשה באתר HR AI','HR AI website application'),
      pool:t('מאגר הארגון','Organization pool'),
      unknown:t('מקור לא צוין','Source not recorded'),
    }[row.source_kind];
  }
  const sourceKey=(row:Bucket)=>JSON.stringify([row.source_kind,row.source_name]);
  const options=new Map((rows??[]).map(row=>[sourceKey(row),sourceLabel(row)]));
  const currentSource=options.has(source)?source:'';
  const shown=(rows??[]).filter(row=>(!stage||row.stage===stage)&&(!currentSource||sourceKey(row)===currentSource));
  const sum=shown.reduce((total,row)=>total+Number(row.total),0);

  return <section className="detailPanel recruitmentSourceStageReport">
    <h2>{t('מועמדויות לפי מקור ושלב','Applications by source and stage')}</h2>
    <p>{t('הדוח מציג את המקור שנרשם ואת השלב הנוכחי. כל מועמדות או שיוך למשרה נספרים פעם אחת.','The report uses the recorded source and the current stage. Each application or job assignment is counted once.')}</p>
    {rows===undefined?<p role="status">{t('טוען דוח מקור ושלב…','Loading source and stage report…')}</p>
      :rows===null?<p role="alert">{t('לא ניתן לטעון את דוח המקור והשלב.','Unable to load the source and stage report.')} <button type="button" onClick={()=>setRetry(value=>value+1)}>{t('ניסיון נוסף','Retry')}</button></p>
      :<>
        <div className="recruitmentSettingsGrid">
          <label>{t('מקור הגשה','Submission source')}
            <select value={currentSource} onChange={event=>setSource(event.target.value)}>
              <option value="">{t('כל המקורות','All sources')}</option>
              {[...options].map(([id,label])=><option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label>{t('שלב נוכחי','Current stage')}
            <select value={stage} onChange={event=>setStage(event.target.value)}>
              <option value="">{t('כל השלבים','All stages')}</option>
              {Object.keys(statusText).map(value=><option key={value} value={value}>{stageName(value,lang,config)}</option>)}
            </select>
          </label>
        </div>
        <p role="status">{t('סך הכול','Total')} <strong>{sum.toLocaleString(lang==='he'?'he-IL':'en-GB')}</strong></p>
        {!shown.length?<p>{t('אין מועמדויות בסינון הנוכחי.','No applications match the selected filters.')}</p>
          :<table className="recruitmentSourceStageTable">
            <thead><tr><th scope="col">{t('מקור','Source')}</th><th scope="col">{t('שלב','Stage')}</th><th scope="col">{t('כמות','Count')}</th></tr></thead>
            <tbody>{shown.map(row=><tr key={sourceKey(row)+row.stage}>
              <td><bdi>{sourceLabel(row)}</bdi></td><td>{stageName(row.stage,lang,config)}</td><td>{row.total}</td>
            </tr>)}</tbody>
          </table>}
      </>}
  </section>;
}
