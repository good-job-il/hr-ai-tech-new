import {withoutNiqqud} from './hebrew-text.mjs';
export const DEFAULT_LANGUAGE = 'en';
export const LANGUAGE_KEY = 'hh-language';
const LANGUAGE_CHOICE_KEY = 'hh-language-choice';

export function explicitSiteLanguage(storage) {
 try {
  const value=storage.getItem(LANGUAGE_CHOICE_KEY);
  return isSiteLanguage(value)?value:null;
 } catch { return null; }
}

export function rememberSiteLanguage(storage, language) {
 if(!isSiteLanguage(language))return;
 try {
  storage.setItem(LANGUAGE_CHOICE_KEY,language);
  storage.setItem(LANGUAGE_KEY,language);
 } catch {}
}

export function isSiteLanguage(value) {
 return value === 'en' || value === 'he';
}

export function siteLanguage(value) {
 return isSiteLanguage(value) ? value : DEFAULT_LANGUAGE;
}

export function restoreSiteLanguage(stored, initial = DEFAULT_LANGUAGE) {
 return isSiteLanguage(stored) ? stored : siteLanguage(initial);
}

const copy = {
 en: {title:'Find Jobs | hr-ai.tech',description:'Find jobs in Israel by role, field, region and city. Explore open positions, build your profile and track your applications with hr-ai.tech.',direction:'ltr'},
 he: {title:'חיפוש משרות | hr-ai.tech',description:'חיפוש עבודה בישראל: משרות פנויות לפי תפקיד, תחום, אזור ועיר. מצאו משרות, צרו פרופיל ועקבו אחר ההגשות שלכם ב-hr-ai.tech.',direction:'rtl'},
};

export function siteLanguageCopy(language) {
 return copy[siteLanguage(language)];
}

export function sitePageTitle(language, jobTitle) {
 const title = typeof jobTitle === 'string' ? withoutNiqqud(jobTitle).trim() : '';
 return title ? `${title} | hr-ai.tech` : siteLanguageCopy(language).title;
}
