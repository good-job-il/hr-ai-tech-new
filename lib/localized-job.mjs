import {unpointedContent} from './hebrew-text.mjs';
import {publicJobBody,publicJobLocation,publicJobTitle} from './public-job-presentation.mjs';

export function localizeJob(job, language) {
  const fields = ['title','description','responsibilities','requirements','benefits'];
  const base = job._original ?? Object.fromEntries([...fields,'location'].map(key=>[key,job[key]??'']));
  const localized = job.localized_content?.[language]??{};
  const content = Object.fromEntries(fields.map(key=>{
    const value = typeof localized[key]==='string' && localized[key].trim()?localized[key]:base[key];
    return [key,key==='title'?publicJobTitle(value,job.external):publicJobBody(value,language)];
  }));
  const location = publicJobLocation({...job,location:base.location??job.location},language);
  return unpointedContent({...job,...content,location,_original:base});
}
