import {withoutNiqqud} from './hebrew-text.mjs';

function words(text){
  return withoutNiqqud(text??'').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(' ')??'';
}

export function candidateRolePriority(title,preferences){
  const normalized=' '+words(title)+' ';
  const includes=role=>{
    const key=words(role);
    return Boolean(key)&&normalized.includes(' '+key+' ');
  };
  if(includes(preferences?.primary_role))return 2;
  return preferences?.additional_roles?.some(includes)?1:0;
}
