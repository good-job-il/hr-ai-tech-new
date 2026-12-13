'use client';

import {useEffect,useState} from 'react';
import {db} from './supabase';

export type CandidateCardContext = {
  city?:string; experience_years?:number|null; headline?:string;
  latest_role_title?:string; latest_role_details?:string;
  driving_license?:string; availability?:string; skills?:string; coordinator_name?:string|null;
};

export function useCandidateCardContext(org:string,id:string|undefined,revision:number){
  const [state,setState]=useState<{id:string;org:string;data:CandidateCardContext|null}|null>(null);
  useEffect(()=>{
    if(!id||!db)return;
    const controller=new AbortController();
    const load=async()=>{
      try{
        const result=await db!.rpc('read_organization_candidate',{candidate:id}).abortSignal(controller.signal);
        if(!controller.signal.aborted)setState({id,org,data:!result.error&&result.data?.organization_id===org?result.data:null});
      }catch{
        if(!controller.signal.aborted)setState({id,org,data:null});
      }
    };
    void load();
    return()=>controller.abort();
  },[org,id,revision]);
  return state&&state.id===id&&state.org===org?state.data:null;
}
