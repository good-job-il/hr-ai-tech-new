import {createHash} from 'node:crypto';
import {load} from 'cheerio';
import {canonicalUrl,parseCareerPage} from './job-source-parser.mjs';
import {JobSourceError} from './public-job-page.mjs';
import {phoenixCareerUrl,phoenixJobPostings} from './phoenix-job-source.mjs';

const maxJobs=20;
const maxDetailPages=8;
const maxAllJobsPages=8;
const maxAllJobsRecords=80;
const list = value => Array.isArray(value) ? value : value == null ? [] : [value];

function plain(value,limit=5500) {
  if(typeof value!=='string')return '';
  const $=load(value);
  $('script,style,iframe,template').remove();
  $('p,div,li,h1,h2,h3,h4,br').append('\n');
  return $('body').text().split(/\n/u).map(line=>line.replace(/\s+/gu,' ').trim()).filter(Boolean).join('\n').slice(0,limit);
}

function postingNodes(html) {
  const $=load(html);
  const postings=[];
  function visit(value) {
    if(Array.isArray(value)){value.forEach(visit);return;}
    if(!value||typeof value!=='object')return;
    if(list(value['@type']).some(type=>typeof type==='string'&&/(?:^|[\/#])JobPosting$/u.test(type)))postings.push(value);
    for(const [key,item] of Object.entries(value))if(key!=='@context'&&item&&typeof item==='object')visit(item);
  }
  $('script[type="application/ld+json"]').each((_,el)=>{
    let data;
    try{data=JSON.parse($(el).text())}catch{return}
    visit(data);
  });
  return postings;
}

const descriptions = {
  responsibilities:/^(?:תחומי אחריות|אחריות|מה תעשו|responsibilities|key responsibilities|what you.ll do)\s*[:：?–-]?$/iu,
  requirements:/^(?:דרישות(?: התפקיד)?|מה נדרש|qualifications|requirements|what you.ll need)\s*[:：?–-]?$/iu,
  benefits:/^(?:תנאים(?: והטבות)?|מה אנחנו מציעים|benefits|what we offer)\s*[:：?–-]?$/iu,
};
function descriptionSections(posting) {
  const sections={description:[],responsibilities:[],requirements:[],benefits:[]};
  let active='description';
  for(const line of plain(posting.description).split('\n')) {
    const heading=Object.keys(descriptions).find(key=>descriptions[key].test(line));
    if(heading)active=heading;
    else if(line)sections[active].push(line);
  }
  return {
    description:sections.description.join('\n')||plain(posting.description),
    responsibilities:plain(posting.responsibilities)||sections.responsibilities.join('\n'),
    requirements:plain(posting.qualifications)||sections.requirements.join('\n'),
    benefits:plain(posting.jobBenefits)||sections.benefits.join('\n'),
  };
}

function greenhouseUrl(url) {
  const page=new URL(url);
  return ['job-boards.greenhouse.io','boards.greenhouse.io'].includes(page.hostname)?page:null;
}

function greenhousePosting(html,url) {
  const page=greenhouseUrl(url);
  if(!page||!/^\/[^/]+\/jobs\/\d+\/?$/u.test(page.pathname))return null;
  const $=load(html);
  const title=$('.job__title h1').first().text().trim();
  const prefix='Job Application for '+title+' at ';
  const pageTitle=$('title').text().trim();
  const description=$('.job__description').first().html();
  if(!title||!description||!pageTitle.startsWith(prefix))return null;
  const location=$('.job__location').first().text().trim().replace(/^(?:Hybrid|Onsite|Remote)\s*[-–]\s*/iu,'');
  return {title,url,description,hiringOrganization:{name:pageTitle.slice(prefix.length)},jobLocation:{address:{addressLocality:location}}};
}

function validSource(url,base) {
  const source=canonicalUrl(url,base);
  if(!source)return '';
  const parsed=new URL(source);
  return parsed.protocol==='https:'&&!parsed.username&&!parsed.password&&!parsed.port?source:'';
}

function sourceKey(site,company) {
  return 'web-'+createHash('sha256').update(new URL(site).hostname+'|'+company.toLowerCase()).digest('hex').slice(0,24);
}
const employmentTypes={FULL_TIME:'full-time',PART_TIME:'part-time',CONTRACTOR:'contract'};

export function jobDraftsFromPage(html,url,careerUrl=url,now=new Date()){
  const nodes=postingNodes(html);
  if(!nodes.length) {
    const posting=greenhousePosting(html,url);
    if(posting)nodes.push(posting);
  }
  const rows=[];
  const seen=new Set();
  for(const node of nodes) {
    if(node.validThrough&&Date.parse(node.validThrough)<now.getTime())continue;
    const source=validSource(node.url||node.mainEntityOfPage?.['@id']||(nodes.length===1?url:''),url);
    const title=plain(node.title,160);
    if(!source||!title||seen.has(source))continue;
    seen.add(source);
    const company=plain(node.hiringOrganization?.name,160);
    const cities=list(node.jobLocation).map(location=>plain(location?.address?.addressLocality,90)).filter(Boolean);
    const location=[...new Set(cities)].join(', ').slice(0,180) || (node.jobLocationType==='TELECOMMUTE'?'מרחוק':'');
    const employment_type=list(node.employmentType).map(type=>employmentTypes[type]).find(Boolean)??'';
    rows.push({source_id:sourceKey(careerUrl,company||source),company,career_url:careerUrl,source_url:source,title,location,
      employment_type,...descriptionSections(node)});
    if(rows.length>=maxJobs)break;
  }
  return rows;
}

function allJobsPage(url) {
  const page=new URL(url);
  if(!['alljobs.co.il','www.alljobs.co.il'].includes(page.hostname))return null;
  const path=page.pathname.toLowerCase();
  if(path==='/search/uploadsingle.aspx'&&/^\d+$/u.test(page.searchParams.get('JobID')??'')){
    return {page,jobId:page.searchParams.get('JobID')};
  }
  if((path==='/employer/hp/default.aspx'&&/^\d+$/u.test(page.searchParams.get('cid')??''))||
    path==='/searchresultsguest.aspx')return {page};
  return null;
}

function allJobsNumber(page) {
  const raw=page.searchParams.get('page');
  return raw===null?1:/^[1-9]\d{0,3}$/u.test(raw)?Number(raw):null;
}

function allJobsListKey(page) {
  const search=new URLSearchParams(page.search);
  search.delete('page');
  search.sort();
  return page.origin+page.pathname.toLowerCase()+'?'+search.toString();
}

function readAllJobsHtml(html,listing) {
  const $=load(html);
  if(/^Radware Page$/iu.test($('title').text().trim()))throw new JobSourceError('source_blocks_import');
  const {page,jobId}=listing;
  const companyHeading=plain($('#h1CompanyNameField').text(),160).replace(/^דרושים\s+/u,'');
  const cards=jobId?$('[id="job-box'+jobId+'"]'):$('#divResults [id^="job-box"],#vacancies [id^="job-box"]');
  const records=new Map();
  cards.each((_,element)=>{
    const card=$(element);
    const id=/^job-box([1-9]\d*)$/u.exec(card.attr('id')??'')?.[1];
    if(!id)return;
    const links=card.find('h2 a,h3 a,a:has(h2),a:has(h3)');
    const title=plain(links.filter((_,e)=>{
      const target=validSource($(e).attr('href'),page.href);
      return target&&allJobsPage(target)?.jobId===id;
    }).first().text(),160);
    const body=card.find('[id="job-content-top-acord'+id+'"]').first();
    if(!title||!body.length)return;
    const employer=card.find('.job-content-top-img img[alt]').first().attr('alt');
    const company=companyHeading||plain(employer,160).replace(/^דרושים\s+ב/u,'')||
      plain(card.find('a[href*="/employer/hp/default.aspx" i]').first().text(),160);
    const cities=card.find('.job-content-top-location a').toArray().map(e=>plain($(e).text(),90)).filter(Boolean);
    const location=[...new Set(cities)].join(', ').slice(0,180);
    const type=plain(card.find('.job-content-top-type').first().text()).replace(/^סוג משרה\s*:\s*/u,'');
    const employment_type=type==='משרה מלאה'?'full-time':type==='משרה חלקית'?'part-time':'';
    const canonical='https://www.alljobs.co.il/Search/UploadSingle.aspx?JobID='+id;
    const employerLink=card.find('a[href*="/employer/hp/default.aspx" i]').first().attr('href');
    const employerPage=employerLink&&validSource(employerLink,page.href);
    const career_url=employerPage&&allJobsPage(employerPage)&&new URL(employerPage).searchParams.has('cid')
      ?employerPage:page.href;
    body.find('a[href*="/employer/hp/default.aspx" i],button,.job-content-top-moretext').remove();
    records.set(canonical,{source_id:sourceKey(canonical,company||canonical),company,career_url,
      source_url:canonical,title,location,employment_type,...descriptionSections({description:body.html()})});
  });
  const pageLinks=new Map();
  const first=allJobsNumber(page);
  if(!jobId&&first!==null) {
    $('a[href]').each((_,element)=>{
      const link=validSource(element.attribs.href,page.href);
      if(!link)return;
      const target=new URL(link);
      const number=allJobsNumber(target);
      if(target.searchParams.has('page')&&number!==null&&number!==first&&allJobsListKey(target)===allJobsListKey(page)){
        pageLinks.set(number,link);
      }
    });
  }
  return {records,pageLinks};
}

async function previewAllJobs(initial,listing,readPage){
  const {records,pageLinks}=readAllJobsHtml(initial.html,listing);
  const visited=new Set([allJobsNumber(listing.page)]);
  let attempted=0;
  let unavailable=0;
  while(records.size<maxAllJobsRecords&&attempted<maxAllJobsPages-1) {
    const next=[...pageLinks].filter(([number])=>!visited.has(number)).sort(([a],[b])=>a-b).slice(0,Math.min(3,maxAllJobsPages-1-attempted));
    if(!next.length)break;
    next.forEach(([number])=>visited.add(number));
    attempted+=next.length;
    const pages=await Promise.all(next.map(async ([number,url])=>{
      try{
        const result=await readPage(url);
        const target=allJobsPage(result.url);
        if(!target||allJobsListKey(target.page)!==allJobsListKey(listing.page)||allJobsNumber(target.page)!==number)return null;
        const parsed=readAllJobsHtml(result.html,target);
        return parsed.records.size?parsed:null;
      }catch{return null}
    }));
    for(const result of pages) {
      if(!result){unavailable++;continue;}
      for(const [key,value] of result.records)if(!records.has(key))records.set(key,value);
      for(const [key,value] of result.pageLinks)pageLinks.set(key,value);
    }
  }
  return {records:[...records.values()].slice(0,maxAllJobsRecords),attempted,unavailable,
    more:records.size>maxAllJobsRecords||[...pageLinks.keys()].some(number=>!visited.has(number))};
}

function previewPhoenix(html,{slug}){
  const career_url='https://www.xnes.co.il/jobs/';
  const company='הפניקס בית השקעות';
  const records=new Map();
  for(const job of phoenixJobPostings(html,slug)) {
    const title=plain(job.title,160);
    if(!title||records.has(job.jobNumber))continue;
    records.set(job.jobNumber,{source_id:sourceKey(career_url,company),company,career_url,
      source_url:career_url+job.name+'/',title,location:'',employment_type:'',
      department:plain(job.jobCategory,160),description:plain(job.subTitle),
      responsibilities:list(job.jobDescription).map(line=>plain(line)).filter(Boolean).join('\n').slice(0,5500),
      requirements:list(job.jobRequirements).map(line=>plain(line)).filter(Boolean).join('\n').slice(0,5500),
      benefits:''});
  }
  return {records:[...records.values()].slice(0,80),attempted:0,unavailable:0,more:records.size>80};
}

function careerDirectory(html,url) {
  const $=load(html);
  const hostname=new URL(url).hostname;
  const candidates=$('a[href]').toArray().flatMap(element=>{
    const link=canonicalUrl($(element).attr('href'),url);
    if(!link||link===url)return [];
    const target=new URL(link);
    const sameSite=target.hostname.replace(/^www\./u,'')===hostname.replace(/^www\./u,'') ||
      target.hostname.endsWith('.'+hostname.replace(/^www\./u,''));
    const path=target.pathname.toLowerCase();
    const careerPath=/(?:career|join-us|jobs|positions)/u.test(path)||['דרושים','קריירה'].some(word=>path.includes(encodeURIComponent(word).toLowerCase()));
    if(!sameSite||!careerPath)return [];
    const label=$(element).text().trim();
    return [{link,priority:/^(?:careers|jobs|דרושים|קריירה)$/iu.test(label)?0:1}];
  });
  return candidates.sort((a,b)=>a.priority-b.priority)[0]?.link;
}

export async function previewJobLink(url,readPage,now=new Date()){
  const initial=await readPage(url);
  const phoenix=phoenixCareerUrl(initial.url);
  if(phoenix)return previewPhoenix(initial.html,phoenix);
  const allJobs=allJobsPage(initial.url);
  if(allJobs)return previewAllJobs(initial,allJobs,readPage);
  const pages=[initial];
  const records=jobDraftsFromPage(initial.html,initial.url,initial.url,now);
  let attempted=0;
  let unavailable=0;
  const readOptional=async link=>{
    try{return await readPage(link)}catch{unavailable++;return null;}
  };

  if(!records.length) {
    const discovery=parseCareerPage(initial.html,initial.url,'',now);
    if(!discovery.candidateLinks.length) {
      const directory=careerDirectory(initial.html,initial.url);
      if(directory) {
        const page=await readOptional(directory);
        if(page){pages.push(page);records.push(...jobDraftsFromPage(page.html,page.url,page.url,now));}
      }
    }
    const listing=pages.at(-1);
    const discovered=parseCareerPage(listing.html,listing.url,'',now);
    const board=greenhouseUrl(listing.url);
    const boardPath=board?.pathname.replace(/\/$/u,'');
    const boardLinks=board&&boardPath!==''
      ? load(listing.html)('a[href]').toArray().map(element=>validSource(element.attribs.href,listing.url))
        .filter(link=>{
          if(!link)return false;
          const page=new URL(link);
          return page.hostname===board.hostname&&page.pathname.startsWith(boardPath+'/jobs/')&&/\/jobs\/\d+\/?$/u.test(page.pathname);
        })
      : [];
    const links=[...new Set([...boardLinks,...discovered.structuredJobs.map(job=>job.sourceUrl),...discovered.candidateLinks.map(job=>job.sourceUrl)])]
      .filter(link=>link!==listing.url&&link!==initial.url);
    for(let start=0;start<Math.min(links.length,maxDetailPages)&&records.length<maxJobs;start+=3){
      const batch=links.slice(start,Math.min(start+3,maxDetailPages));
      attempted+=batch.length;
      const details=await Promise.all(batch.map(readOptional));
      for(const detail of details){
        if(!detail)continue;
        records.push(...jobDraftsFromPage(detail.html,detail.url,listing.url,now));
      }
    }
    return {records:[...new Map(records.map(job=>[job.source_url,job])).values()].slice(0,maxJobs),
      attempted,unavailable,more:links.length>maxDetailPages||records.length>maxJobs};
  }
  return {records,attempted,unavailable,more:records.length===maxJobs};
}
