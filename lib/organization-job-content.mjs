import {careerLabel,roleForJob} from './career-taxonomy.mjs';

const headings = {
  'תיאור התפקיד':'description', 'תיאור המשרה':'description', 'מהות התפקיד':'description',
  'job description':'description', 'job summary':'description',
  'תחומי אחריות':'responsibilities', 'אחריות':'responsibilities',
  'responsibilities':'responsibilities', 'key responsibilities':'responsibilities',
  'דרישות התפקיד':'requirements', 'דרישות':'requirements',
  'requirements':'requirements', 'qualifications':'requirements',
  'תנאים והטבות':'benefits', 'תנאי עבודה':'benefits', 'תנאים':'benefits', 'הטבות':'benefits',
  'benefits':'benefits', 'working conditions':'benefits', 'what we offer':'benefits',
};

const sectionHeading = new RegExp(
  '(?:^|[\\n]| {2,})[ \\t]*(' + Object.keys(headings).join('|') + ')\\s*[:：][ \\t]*', 'gim',
);

export function structureOrganizationJob(job) {
  const text=job.description??'';
  const matches=[...text.matchAll(sectionHeading)];
  if(!matches.some(match=>headings[match[1].toLowerCase()]!=='description'))return job;
  const sections={...job,description:text.slice(0,matches[0].index).trim()};
  for(let index=0;index<matches.length;index++){
    const match=matches[index];
    const key=headings[match[1].toLowerCase()];
    const body=text.slice(match.index+match[0].length,matches[index+1]?.index).trim();
    if(body&&!sections[key]?.includes(body)){
      sections[key]=[sections[key],body].filter(Boolean).join('\n\n');
    }
  }
  return {...sections,description:sections.description||job.title};
}


export function organizationJobField(job,lang) {
  const saved=job.category?.trim();
  if(saved)return careerLabel(saved,lang);
  const inferred=roleForJob(job)?.field;
  return inferred?careerLabel(inferred,lang):'';
}
