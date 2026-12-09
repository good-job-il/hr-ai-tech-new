import catalog from './data/public-cv-catalog.json' with {type: 'json'};
import {matchingPublicRoleCodes, roleForJob} from './career-taxonomy.mjs';
import {withoutNiqqud} from './hebrew-text.mjs';

export {catalog, phrase as publicResumePhrase};

const words = value => withoutNiqqud(String(value ?? '')).normalize('NFKC')
  .toLowerCase().replace(/(?<=[\u05d0-\u05ea])\/(?:ית|ת|ה)(?=\s|$)/gu, '')
  .match(/[\p{L}\p{N}]+/gu) ?? [];
const phrase = value => words(value).join(' ');
const terms = item => [item.he, item.en, ...item.aliases].map(phrase);
const catalogMatches = (kind, test) => Object.entries(catalog[kind])
  .filter(([, item]) => terms(item).some(test)).map(([code]) => code);
const roleAliases = new Map([
  ['analysis', ['data-analyst', 'data-scientist', 'financial-analyst', 'bi']],
  ['ניתוח', ['data-analyst', 'data-scientist', 'financial-analyst', 'bi']],
  ['מנתח', ['data-analyst']],
  ['מנתחת', ['data-analyst']],
  ['נהגים', ['driver', 'truck-driver']],
]);

export function publicCvEmployerCode(query) {
  const normalized = phrase(query);
  return normalized ? catalogMatches('employers', term => term === normalized)[0] ?? '' : '';
}

export function publicCvKeywordGroups(query) {
  return publicResumeKeywordGroups(query).map(group => group.codes);
}

export function publicResumeKeywordGroups(query) {
  return [...new Set(words(query))].slice(0, 12).map(word => ({word, codes:[
    ...new Set([...matchingPublicRoleCodes(word), ...(roleAliases.get(word) ?? [])].map(code => 'role:' + code)),
    ...catalogMatches('skills', term => term.split(' ').some(part => part.startsWith(word))).map(code => 'skill:' + code),
    ...catalogMatches('education', term => term.split(' ').some(part => part.startsWith(word))).map(code => 'education:' + code),
  ]}));
}

export function cvSummarySuggestions(fields) {
  const experience = fields.experience ?? '';
  const roles = experience.split('\n').map(title => roleForJob({title})?.id).filter(Boolean);
  const matches = (kind, value) => {
    const text = ' ' + phrase(value) + ' ';
    return catalogMatches(kind, term => text.includes(' ' + term + ' '));
  };
  return {
    previous_role_codes: [...new Set(roles)].slice(0, 3),
    skill_codes: matches('skills', [fields.skills, experience].join('\n')).slice(0, 8),
    employer_codes: matches('employers', experience).slice(0, 3),
    education_code: matches('education', fields.education).at(-1) ?? '',
  };
}
