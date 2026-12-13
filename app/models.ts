import {normalizePlace,recognizeLocalities} from '../lib/israel-geography.mjs';

export type Job={status?:string;closure_reason?:'filled'|null;featuredRank?:number;is_public?:boolean;preview?:boolean;client_id?:string|null;localized_content?:Record<string,Record<string,string>>;source_id?:string;id:string;title:string;location:string;type:string;description:string;organization_id:string;organization:{name:string}|null;external?:boolean;category?:string;work_mode?:string;experience_years?:number|null;salary_min?:number|null;salary_max?:number|null;created_at?:string;verified_at?:string;responsibilities?:string;requirements?:string;benefits?:string};
export type OrganizationJob = Job & {status?:string};
export type Application={handler_id?:string|null;manual?:boolean;source?:string;source_code?:string|null;board_sources?:string[];guest_email?:string|null;candidate_id:string|null;id:string;status:string;cover_letter:string;created_at:string;job:Job|null;external_job_id?:string|null};
export const statusText:Record<string,[string,string]>={submitted:['חדש','New'],reviewing:['סינון ראשוני','Screening'],interview:['ראיון','Interview'],offer:['הצעה','Offer'],hired:['התקבלו','Hired'],rejected:['נדחתה','Rejected'],withdrawn:['בוטלה','Withdrawn']};
export function terms(job:Pick<Job,'description'|'requirements'>){return [...new Set((job.description+' '+(job.requirements??'')).match(/\b(?:React|Node\.js|TypeScript|Python|JavaScript|AWS|GCP|Docker|Kubernetes|SQL|PostgreSQL|Figma|Java|Scala|Golang|Terraform|CI\/CD|LLM)\b/g)??[])].slice(0,8)}
export function jobCandidateFilters(job:Pick<Job,'title'|'location'|'requirements'|'experience_years'|'work_mode'>):Record<string,string>{
  const title=job.title.split(/\s+[|–—-]\s+/)[0].trim();
  const location=job.location.trim();
  const places=job.work_mode==='remote'?[]:recognizeLocalities(location);
  const city=places.length===1&&places[0].aliases.includes(normalizePlace(location))?location:'';
  const [skill]=terms({description:'',requirements:job.requirements});
  return {
    ...(title?{job_title:title}:{}),
    ...(city?{city}:{}),
    ...(skill?{skill}:{}),
    ...(job.experience_years!=null?{experience_min:String(job.experience_years)}:{}),
  };
}
export function jobKey(j:Pick<Job,'id'|'external'>){return (j.external?'external:':'job:')+j.id}
