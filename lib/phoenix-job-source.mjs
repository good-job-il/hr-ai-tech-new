import acorn from 'next/dist/compiled/acorn/acorn.js';
import {load} from 'cheerio';

export function phoenixCareerUrl(url) {
  const page=new URL(url);
  if(!['xnes.co.il','www.xnes.co.il'].includes(page.hostname))return null;
  const match=/^\/jobs(?:\/([a-z\d]+(?:-[a-z\d]+)*-[1-9]\d*))?\/?$/iu.exec(page.pathname);
  return match?{slug:match[1]??''}:null;
}

const wantedFields=new Set(['name','jobNumber','title','subTitle','jobDescription','jobRequirements','jobCategory']);
function fieldName(node) {
  if(node.type!=='Property'||node.computed||node.kind!=='init'||node.method)return '';
  return node.key.type==='Identifier'?node.key.name:node.key.value;
}

function phoenixPayload(script,slug) {
  // Nuxt shares literals with IIFE arguments. Parse the data without evaluating third-party code.
  const statement=acorn.parse(script,{ecmaVersion:2020}).body[0];
  const assignment=statement?.expression;
  const left=assignment?.left;
  const call=assignment?.right;
  if(assignment?.type!=='AssignmentExpression'||assignment.operator!=='='||left?.object?.name!=='window'||
    left?.property?.name!=='__NUXT__'||left.computed||call?.type!=='CallExpression'||call.callee.type!=='FunctionExpression')return [];
  const body=call.callee.body.body;
  if(body.length!==1||body[0].type!=='ReturnStatement')return [];
  const literal=(node)=>{
    if(node?.type==='Literal'&&['string','number'].includes(typeof node.value))return node.value;
    return undefined;
  };
  const args=new Map(call.callee.params.map((param,index)=>[param.name,literal(call.arguments[index])]));
  const scalar=node=>node?.type==='Identifier'?args.get(node.name):literal(node);
  const value=node=>node.type==='ArrayExpression'?node.elements.map(scalar).filter(item=>typeof item==='string'):scalar(node);
  const fields=node=>Object.fromEntries(node.properties.filter(p=>wantedFields.has(fieldName(p))).map(p=>[fieldName(p),value(p.value)]));
  const pending=[body[0].argument];
  while(pending.length) {
    const node=pending.pop();
    if(node?.type==='ObjectExpression'){
      const bank=node.properties.find(p=>fieldName(p)==='jobsBank')?.value;
      if(!slug&&bank?.type==='ArrayExpression')return bank.elements.filter(p=>p?.type==='ObjectExpression').map(fields);
      if(slug&&node.properties.some(p=>fieldName(p)==='jobNumber')){
        const job=fields(node);
        if(typeof job.name==='string'&&job.name.toLowerCase()===slug.toLowerCase())return [job];
      }
      pending.push(...node.properties.map(p=>p.value));
    }else if(node?.type==='ArrayExpression'){
      for(const item of node.elements)pending.push(item);
    }
  }
  return [];
}

export function phoenixJobPostings(html,slug) {
  const $=load(html);
  const script=$('script:not([src])').toArray().map(element=>$(element).text().trim())
    .find(content=>/^window\.__NUXT__\s*=/u.test(content));
  if(!script)return [];
  try{return phoenixPayload(script,slug).filter(job=>
    Number.isSafeInteger(job.jobNumber)&&job.jobNumber>0&&typeof job.name==='string'&&
    /^[a-z\d]+(?:-[a-z\d]+)*$/iu.test(job.name)&&job.name.endsWith('-'+job.jobNumber)&&typeof job.title==='string');
  }catch{return [];}
}
