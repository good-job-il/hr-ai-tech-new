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
  const prior = typeof candidate?.previous_roles === 'string' ? candidate.previous_roles.split(/[\r\n;,|]+/u) : [];
  const sourceMonth = updateMonth(candidate?.source_updated_at);
  const systemMonth = updateMonth(candidate?.updated_at);
  const latestRole = roleCode(normalize(candidate?.latest_role_title));
  const latestExperience = matchingCodes(experienceTerms,normalize(candidate?.latest_role_details));
  const latestWorkplaces = matchingCodes(workplaceTerms,normalize(candidate?.latest_role_details));
  return {
    role_code: roleCode(normalize(candidate?.headline)),
    experience_band: experienceBand(candidate?.experience_years),
    experience_codes: matchingCodes(experienceTerms, experience),
    previous_role_codes: [...new Set(prior.map(value => roleCode(normalize(value))).filter(Boolean))].slice(0,3),
    workplace_codes: matchingCodes(workplaceTerms, workplaceEvidence),
    ...(sourceMonth || systemMonth ? {updated_month:sourceMonth || systemMonth, updated_in_source:Boolean(sourceMonth)} : {}),
    ...(latestRole ? {latest_role:{role_code:latestRole,experience_codes:latestExperience,workplace_codes:latestWorkplaces}} : {}),
  };
}


function updateMonth(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:$|T)/u.test(value)) return null;
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return null;
  return value.length===10 ? value.slice(0,7) : new Intl.DateTimeFormat('sv-SE',{
    timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',
  }).format(time);
}
