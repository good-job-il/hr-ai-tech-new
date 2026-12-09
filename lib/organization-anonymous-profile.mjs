import { exactCareerRole, normalizeCareer } from './career-taxonomy.mjs';
import { withoutNiqqud } from './hebrew-text.mjs';

const experienceTerms = {
  delivery:/חלוקת סחורה|הפצת סחורה|משלוחים|הובלה ושינוע סחורות|deliveries|route delivery/u,
  truck:/נהיגה (?:ותפעול |ב)?משאית|נהיגה ברכב כבד|truck driving|heavy vehicle driving/u,
  warehouse:/ניהול מלאי|עבודת מחסן|תפעול מלגזה|inventory management|warehouse operations|forklift operation/u,
  service:/שירות לקוחות|customer service/u,
  accounts:/הנהלת חשבונות|bookkeeping|accounts payable/u,
};

const workplaceTerms = {
  transport:/חברת הסעות|תחבורה ציבורית|transport company|bus operator/u,
  logistics:/מחסן והפצה|מערך הפצה|חברת הפצה|מרכז לוגיסטי|חברת לוגיסטיקה|logistics company|distribution center|distribution warehouse/u,
  retail:/רשת קמעונאית|רשת מזון|retail chain|supermarket chain/u,
  manufacturing:/מפעל תעשייתי|factory|manufacturing plant/u,
  healthcare:/בית חולים|מרכז רפואי|hospital|medical center/u,
};

function roleCode(value) {
  if (value === 'מלגזן ועובד לוגיסטי' || value === 'forklift operator and logistics worker') {
    return 'forklift-logistics';
  }
  return exactCareerRole(value);
}

function experienceBand(years) {
  if (typeof years !== 'number' || !Number.isFinite(years) || years < 1) return null;
  if (years < 4) return 'one-to-three';
  if (years < 7) return 'four-to-six';
  return 'seven-plus';
}

function matchingCodes(terms, value) {
  return Object.entries(terms).flatMap(([code, pattern]) => pattern.test(value) ? [code] : []);
}

// The caller has already passed the private pool's authorization. Raw
// fields never leave the server; the response contains only fixed codes.
export function organizationAnonymousProfile(candidate) {
  const normalize = value => typeof value === 'string' ? normalizeCareer(withoutNiqqud(value)) : '';
  const experience = normalize(candidate?.experience);
  const workplaceEvidence = [experience,normalize(candidate?.current_company),normalize(candidate?.previous_companies)]
    .filter(Boolean).join(' ');
  const prior = typeof candidate?.previous_roles === 'string' ? candidate.previous_roles.split(/[\\r\\n;,|]+/u) : [];
  return {
    role_code: roleCode(normalize(candidate?.headline)),
    experience_band: experienceBand(candidate?.experience_years),
    experience_codes: matchingCodes(experienceTerms, experience),
    previous_role_codes: [...new Set(prior.map(value => roleCode(normalize(value))).filter(Boolean))].slice(0,3),
    workplace_codes: matchingCodes(workplaceTerms, workplaceEvidence),
  };
}
