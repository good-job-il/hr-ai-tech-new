import {withoutNiqqud} from './hebrew-text.mjs';
import details from './verified-job-conditions.json' with {type:'json'};

/** @typedef {{revision:string,branch?:string[],schedule?:string[],pay?:string[],transport?:string[]}} Conditions */
/** @param {string} text */
function fingerprint(text){
  const compact=withoutNiqqud(text).normalize('NFC').replace(/\s+/g,' ').trim();
  let hash=2166136261;
  for(const letter of compact) hash=Math.imul(hash^letter.codePointAt(0),16777619);
  return (hash>>>0).toString(16);
}

/** @param {{id?:string,external?:boolean,title:string,description:string}} job */
export function verifiedJobConditions(job){
  if(!job.id||job.external)return null;
  const match=(/** @type {Record<string,Conditions>} */(details))[job.id];
  return match?.revision===fingerprint(job.title+'\n'+job.description)?match:null;
}
