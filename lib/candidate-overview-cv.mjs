import {withoutNiqqud} from './hebrew-text.mjs';

const comparable = value => withoutNiqqud(value??'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const phone = value => (value??'').replace(/\D/g,'').replace(/^972/,'0');
const email = value => (value??'').trim().toLowerCase();
const otherDocument = /(?:רישיון|רשיון|תעודת זהות|אישור|תעודה|דרכון|חוזה|הפניה|\b(?:licen[cs]e|passport|certificate|agreement|contract|referral)\b)/iu;

/** Generic filenames only qualify when the content resembles this candidate's CV. */
export async function findCandidateCv(documents,identity,readFields,signal) {
  const name = comparable(identity.full_name);
  const contactEmail = email(identity.email);
  const contactPhone = phone(identity.phone);
  for(const document of documents){
    if(signal.aborted)return null;
    if(otherDocument.test(document.label))continue;
    try{
      const fields = await readFields(document.id,signal);
      if(signal.aborted)return null;
      const matchesIdentity = (name && comparable(fields.full_name)===name)
        || (contactEmail && email(fields.email)===contactEmail)
        || (contactPhone && phone(fields.phone)===contactPhone);
      const sections = [fields.experience,fields.education,fields.skills].filter(value=>typeof value==='string'&&value.trim());
      if(matchesIdentity&&sections.length>=2)return document;
    }catch{
      if(signal.aborted)return null;
    }
  }
  return null;
}
