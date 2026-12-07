import taxonomy from './data/career-taxonomy.json' with {type:'json'};
import {withoutNiqqud} from './hebrew-text.mjs';
export const fields=taxonomy.fields,roles=taxonomy.roles;
export const normalizeCareer=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[״׳]/g,'').replace(/["'״׳.,/()–—_-]/g,' ').replace(/\s+/g,' ').trim();
const indexed=roles.map(r=>({...r,terms:[r.he,r.en,...r.aliases].map(normalizeCareer)}));
const cache=new Map();
export function roleForJob(job){const title=normalizeCareer(job.title);if(cache.has(title))return cache.get(title);let best=null,score=0;for(const r of indexed)for(const term of r.terms){if(term.length<2)continue;if((' '+title+' ').includes(' '+term+' ')&&term.length>score){best=roles.find(x=>x.id===r.id);score=term.length}}if(cache.size>4000)cache.clear();cache.set(title,best);return best}
const sourceFields={'ניהול':'management','finance':'finance','כספים ופיננסים':'finance','r&d':'software','engineering':'software','operations':'operations','gtm':'sales','marketing':'marketing','product':'product','human resources':'hr','customer tech & ai':'service','customer success':'service','partnerships':'sales','consulting (sales)':'sales','ceo office':'management','design':'product','security':'infrastructure','services':'service'};
export function fieldForJob(job){return roleForJob(job)?.field??sourceFields[normalizeCareer(job.category)]??'unclassified'}
export function careerLabel(id,lang='he'){return [...fields,...roles].find(x=>x.id===id)?.[lang]??id}
export function exactCareerRole(value){
 const query=normalizeCareer(value);
 if(!query)return null;
 const labelMatches=indexed.filter(role=>[role.he,role.en].some(label=>normalizeCareer(label)===query));
 if(labelMatches.length===1)return labelMatches[0].id;
 const matches=indexed.filter(role=>role.terms.includes(query));
 return matches.length===1?matches[0].id:null;
}

function publicRoleWords(value){
 return normalizeCareer(withoutNiqqud(value)).match(/[\p{L}\p{N}]+/gu)??[];
}
const publicRoleIndex=indexed.map(role=>({
 id:role.id,
 words:[...new Set(role.terms.flatMap(publicRoleWords))],
}));
export function matchingPublicRoleCodes(query,mode='all'){
 const words=[...new Set(publicRoleWords(query))];
 if(!words.length)return [];
 const exact=exactCareerRole(withoutNiqqud(query));
 const matches=publicRoleIndex.filter(role=>{
  const matchesWord=word=>role.words.some(term=>term===word||(word.length>=2&&term.startsWith(word)));
  return mode==='any'?words.some(matchesWord):words.every(matchesWord);
 }).map(role=>role.id);
 return exact?[exact,...matches.filter(id=>id!==exact)]:matches;
}
export function fieldMatches(job,id){return !id||fieldForJob(job)===id||(!fields.some(f=>f.id===id)&&job.category===id)}
export function roleMatches(job,id){return !id||roleForJob(job)?.id===id}
export function fieldOptions(jobs,lang){const counts=new Map();for(const job of jobs){const field=fieldForJob(job);counts.set(field,(counts.get(field)??0)+1)}const options=fields.map(f=>({key:f.id,name:f[lang],count:counts.get(f.id)??0}));const other=counts.get('unclassified')??0;if(other)options.push({key:'unclassified',name:lang==='he'?'טרם סווג':'Unclassified',count:other});return options}
export function roleOptions(jobs,field,query,lang){const q=normalizeCareer(query),counts=new Map();for(const job of jobs){const role=roleForJob(job)?.id;if(role)counts.set(role,(counts.get(role)??0)+1)}return indexed.filter(r=>(!field||r.field===field)&&(!q||r.terms.some(t=>t.includes(q)))).map(r=>({id:r.id,name:r[lang],count:counts.get(r.id)??0})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,lang))}
export function taxonomyKeywordMatches(job,query){const q=normalizeCareer(query);if(q.length<2)return false;const r=roleForJob(job);return !!r&&indexed.find(x=>x.id===r.id).terms.some(t=>t===q)}
