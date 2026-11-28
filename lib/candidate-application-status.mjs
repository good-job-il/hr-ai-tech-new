'use strict';

/** @type {Record<string, [string, string]>} */
const stages = {
  reviewing: ['בבדיקה', 'In review'],
  interview: ['שלב ראיון', 'Interview stage'],
  offer: ['שלב הצעה', 'Offer stage'],
  hired: ['הסתיימה בגיוס', 'Hired'],
  rejected: ['המועמדות נדחתה', 'Application rejected'],
  withdrawn: ['המועמדות בוטלה', 'Application withdrawn'],
};

/** @param {boolean} external @param {'he' | 'en'} lang */
export function applicationReceipt(external, lang) {
  if (external) return lang === 'he' ? 'נקלטה ב-hr-ai.tech' : 'Received by hr-ai.tech';
  return lang === 'he' ? 'זמינה לצוות הגיוס' : 'Available to the recruiting team';
}

/** @param {string | null} status @param {boolean} external @param {'he' | 'en'} lang */
export function candidateApplicationStage(status, external, lang) {
  if (status === 'submitted') return applicationReceipt(external, lang);
  if (status && Object.hasOwn(stages, status)) return stages[status][lang === 'he' ? 0 : 1];
  return lang === 'he' ? 'סטטוס לא זמין' : 'Status unavailable';
}

/** @param {boolean} external @param {'he' | 'en'} lang */
export function applicationRouteDescription(external, lang) {
  if (external) return lang === 'he'
    ? 'ההגשה התקבלה אצל צוות hr-ai.tech. אין במערכת אישור שהועברה למעסיק.'
    : 'The hr-ai.tech team received this application. There is no recorded confirmation of forwarding to the employer.';
  return lang === 'he'
    ? 'צוות הגיוס שמנהל את המשרה יכול לראות את ההגשה במערכת.'
    : 'The recruiting team managing this position can view the application in hr-ai.tech.';
}
