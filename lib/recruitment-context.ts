export type HiringTarget = {jobId:string; recordId?:string; manual?:boolean};
export type ListScroll = {page:number; box:number};
export type CandidateListState = {
  query:string; pool:string; advanced:Record<string,string>; page:number;
  sort:{key:import('../app/candidate-column-settings').CandidateColumn; direction:'asc'|'desc'};
  section:string; advancedOpen:boolean;
};
export type JobListState = {query:string; status:string; visibility:string; selected:string; tab:string};
export type BoardListState = {query:string; stage:string; view:string};
export type RecruitmentListMemory = {
  candidates?:CandidateListState; jobs?:JobListState; boards:Map<string,BoardListState>;
  candidateSearchJobId?:string;
  returnToSearchJob?:boolean;
  candidateScroll:ListScroll; jobScroll:ListScroll;
};

export function beginJobCandidateSearch(memory:RecruitmentListMemory,job:{id:string;title:string;location:string}){
  memory.candidateSearchJobId=job.id;
  memory.returnToSearchJob=true;
  memory.candidates={
    query:'',pool:'all',advanced:{role:job.title,city:job.location},
    page:0,sort:memory.candidates?.sort??{key:'name',direction:'asc'},section:'pool',advancedOpen:true,
  };
  memory.candidateScroll={page:0,box:0};
}
