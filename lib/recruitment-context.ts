export type HiringTarget = {jobId:string; recordId?:string; manual?:boolean; client?:{id:string;name:string}; returnTo?:'clients'|'candidates'|'work'|'interviews'};
export type ListScroll = {page:number; box:number};
export type CandidateListState = {
  query:string; pool:string; advanced:Record<string,string>; page:number;
  sort:{key:import('../app/candidate-column-settings').CandidatePoolSort; direction:'asc'|'desc'};
  section:string; advancedOpen:boolean;
  pageSize?:20|50; display?:'compact'|'detailed'; savedSearchesOpen?:boolean;
};
export const defaultCandidatePoolSort = {key:'created_at',direction:'desc'} as const;
export type CandidateSearchScope = 'query'|'experience_query'|'company'|'previous_role'|'skill';
export type CandidateSearchEntry = {term:string;scope:CandidateSearchScope;openFilters:boolean};
export function candidateSearchList(entry:CandidateSearchEntry,previous?:CandidateListState):CandidateListState {
  const term=entry.term.trim();
  return {
    query:entry.scope==='query'?term:'',
    advanced:term&&entry.scope!=='query'?{[entry.scope]:term}:{},
    pool:'all',
    page:0,
    sort:previous?.sort.key==='relevance'?{key:'name',direction:'asc'}:previous?.sort??defaultCandidatePoolSort,
    section:'pool',
    advancedOpen:entry.openFilters,
    ...(previous?.pageSize?{pageSize:previous.pageSize}:{}),...(previous?.display?{display:previous.display}:{}),
  };
}
export type JobListState = {query:string; status:string; visibility:string; selected:string; tab:string; clientFilter?:string};
export type ApplicantSort = 'match'|'newest'|'oldest';
export type BoardListState = {query:string; stage:string; view:string; rankByMatch:boolean; sortOrder?:ApplicantSort; columns?:import('../app/recruitment-team-views').RecruitmentColumn[]};
export type RecruitmentListMemory = {
  candidates?:CandidateListState; jobs?:JobListState; boards:Map<string,BoardListState>;
  candidateScroll:ListScroll; jobScroll:ListScroll;
};
