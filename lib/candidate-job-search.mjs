import {fieldMatches,roleMatches,taxonomyKeywordMatches} from './career-taxonomy.mjs';
import {regionMatches} from './job-regions.mjs';
import {locationMatches} from './location-search.mjs';
import {applicantKey} from './recruitment-applicant-navigation.mjs';

/** @typedef {{query:string, role?:string, location:string, region?:string, category:string}} SearchFilters */
/** @param {SearchFilters} filters */
export function savedSearchFilters(filters) {
  return {
    query:filters.query.trim(), role:filters.role??'', location:filters.location.trim(),
    region:filters.region??'', category:filters.category,
  };
}

/** @param {{id:string,external?:boolean,title:string,location:string,category?:string,description:string,organization?:{name:string}|null}} job
 * @param {SearchFilters} filters @param {Set<string>} remoteIds @param {string[]} queryTerms */
export function matchesSearch(job, filters, remoteIds, queryTerms) {
  const key=(job.external?'external:':'job:')+job.id;
  const text=[job.title,job.description,job.organization?.name,job.category].join(' ').toLocaleLowerCase();
  const keyword=!filters.query||remoteIds.has(key)||taxonomyKeywordMatches(job,filters.query)
    ||queryTerms.some(term=>text.includes(term.toLocaleLowerCase()));
  return (filters.role?roleMatches(job,filters.role):keyword)
    &&regionMatches(job.location,filters.region??'')
    &&locationMatches(job.location,filters.location)
    &&fieldMatches(job,filters.category);
}

/** @param {{id:string,status:string,manual?:boolean,created_at:string}[]} rows @param {Record<string,number>} scores */
export function rankNewApplications(rows, scores) {
  const recent=rows.filter(row=>row.status==='submitted'&&!row.manual)
    .sort((a,b)=>(scores[b.id]??-1)-(scores[a.id]??-1)||Date.parse(b.created_at)-Date.parse(a.created_at));
  let index=0;
  return rows.map(row=>row.status==='submitted'&&!row.manual?recent[index++]:row);
}

/** @template {{id:string,manual?:boolean,created_at:string}} T
 * @param {T[]} rows @param {'match'|'newest'|'oldest'} order
 * @param {Record<string,{percentage:number|null}>} coverage
 */
export function sortJobApplicants(rows, order, coverage) {
  return [...rows].sort((a,b)=>{
    const aKey=applicantKey(a);
    const bKey=applicantKey(b);
    const difference=(coverage[bKey]?.percentage??-1)-(coverage[aKey]?.percentage??-1);
    if(order==='match'&&difference)return difference;
    const date=Date.parse(a.created_at)-Date.parse(b.created_at);
    return (order==='oldest'?date:-date)||aKey.localeCompare(bKey);
  });
}
