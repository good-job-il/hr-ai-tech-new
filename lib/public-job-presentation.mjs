import {displayJobTitle} from './hebrew-text.mjs';
import {localityLabel,normalizePlace,recognizeLocalities,regions,regionMatches} from './israel-geography.mjs';

// Cities stated in the original postings when the city field was left blank.
const citiesFromPosting = {
  '4433bb8a-e0f7-426c-aabf-6435134e1d47':'פתח תקווה',
  '7f58143f-d0c9-466c-930d-85c99c457544':'מודיעין-מכבים-רעות',
  'c3338db1-96cd-4078-a1ec-2d1a5b1adbe7':'קריית גת',
  'aa6fb0bf-499d-49b8-bbef-461cd7b9d81d':'קריית גת',
  '5ed09ee8-8ded-4ed4-b9bd-1f53a27d2309':'אבן יהודה',
  '6a08cff1-1e60-4e4c-97c2-29bf65828cb8':'חולון',
};
const editedTitles = new Map([
  ['נציג/ת תמיכה טכני - קריית גת','נציג/ת תמיכה טכנית בקריית גת'],
  ['נציג/ת גבייה – תנאים מעולים ואופק קידומי','נציג/ת גבייה'],
  ['אחראי/ת גבייה משפטית בפתח תקווה | בונוסים ואופק קידום','אחראי/ת גבייה משפטית בפתח תקווה'],
  ['נהג/ת משלוחים | רכב צמוד | תנאים מעולים','נהג/ת משלוחים עם רכב צמוד'],
  ['טכנאי/ת מעבדה – עבודה טכנית במודיעין','טכנאי/ת מעבדה במודיעין'],
  ['עובדי סניף לרשת קמעונאית מובילה | מגוון תפקידים | עבודה גמישה ויציבה','עובדי סניף לרשת קמעונאית'],
]);

export function publicJobTitle(value, external) {
  const title = displayJobTitle(value);
  return !external ? editedTitles.get(title)??title : title;
}

const unknownLocation = /^(?:לא צוין (?:במקור|בפרסום)|לא נמסר|not (?:provided|specified)|israel|ישראל)$/i;
const regionOnly = new Map([
  ['תל אביב והמרכז','tel-aviv'], ['ת א והמרכז','tel-aviv'],
  ['חיפה והצפון','north'], ['באר שבע והדרום','south'],
]);
const namedWorkAreas = new Map([
  ['איירפורט סיטי', {he:'איירפורט סיטי',en:'Airport City'}],
  ['airport city', {he:'איירפורט סיטי',en:'Airport City'}],
]);
const namedAddresses = /(?:הצורן\s+13|אודם\s+4|שדרות הרכס\s+58|רימון\s+4|תמוז\s+16\b|השרברב\s+10\b|גזית\s+7(?=\s|[.,;]|$)|המשביר לחקלאי הדסים|סניף המרכבה|13\s+HaTzoran(?:\s+St\.?)?|4\s+(?:Odem|Rimon)(?:\s+St\.?)?|58\s+HaReches(?:\s+Blvd\.?)?)/giu;
const streetAddress = /(?:\b\d{1,5}\s+[\p{L}][\p{L}\s.'’-]{1,55}\s(?:street|st\.?|avenue|ave\.?|road|rd\.?|boulevard|blvd\.?)(?=[,\s.)]|$)|(?:רחוב|רח['׳]|שדרת|שדרות)\s+[\p{L}][\p{L}\s'"׳״’-]{1,55}\s+\d{1,5}(?:[א-תa-z])?)/giu;

function withoutStreet(value) {
  return value.replace(namedAddresses,'').replace(streetAddress,'');
}

export function publicJobLocation(job, lang) {
  let location = String(job.location??'').trim();
  if (!location || unknownLocation.test(location)) {
    location = !job.external ? citiesFromPosting[job.id]??'' : '';
  }
  if (!location) return '';
  const result = new Set();
  for (const part of withoutStreet(location).split(/[,;]/)) {
    const place = normalizePlace(part);
    const workArea = namedWorkAreas.get(place);
    if (workArea) {
      result.add(workArea[lang]);
      continue;
    }
    const regional = regionOnly.get(place);
    if (regional) {
      result.add(regions.find(region=>region.key===regional)[lang]);
      continue;
    }
    const cities = recognizeLocalities(part);
    if (cities.length) {
      for (const city of cities) result.add(localityLabel(city,lang));
      continue;
    }
    for (const region of regions) {
      if (regionMatches(part,region.key)) result.add(region[lang]);
    }
  }
  return [...result].join(', ');
}

const rate = /(?:(?:₪|ש[״"]ח|ILS|NIS|\$|€|£)\s*\d[\d,.]*|\d[\d,.]*\s*(?:₪|ש[״"]ח|ILS|NIS|\$|€|£))\s*(?:לשעה|שעתי|hourly|per\s+hour|\/\s*(?:hr|hour)\b)/giu;
const monthlyAveragePatterns = [
  /שכר ממוצע עם שעות נוספות\s*[:–-]?\s*(?:כ[־-]?\s*)?(?<min>\d[\d,.]*)(?:\s*[–-]\s*(?<max>\d[\d,.]*))?\s*(?:₪|ש[״"]ח)(?:\s+ברוטו)?\s+בחודש/iu,
  /שכר חודשי ממוצע(?: למשרה מלאה)?\s*[:–-]?\s*(?:כ[־-]?\s*)?(?<min>\d[\d,.]*)(?:\s*[–-]\s*(?<max>\d[\d,.]*))?\s*(?:₪|ש[״"]ח)/iu,
  /average monthly (?:salary|pay)(?: for a full-time (?:position|role))?\s*[:–-]?\s*(?:about\s+|approximately\s+|~)?(?:₪|ILS|NIS)\s*(?<min>\d[\d,.]*)(?:\s*[–-]\s*(?:(?:₪|ILS|NIS)\s*)?(?<max>\d[\d,.]*))?/iu,
];

const salaryAmount = value => Number(value.replaceAll(',','').replace(/\.$/,''));

export function publicMonthlySalary(job) {
  for (const text of [job._original?.benefits, job._original?.description, job.benefits, job.description]) {
    for (const [index, pattern] of monthlyAveragePatterns.entries()) {
      const match = String(text??'').match(pattern);
      if (!match?.groups) continue;
      const min = salaryAmount(match.groups.min);
      const max = salaryAmount(match.groups.max??match.groups.min);
      if (Number.isFinite(max) && min>0 && min<=max) {
        return {kind:index===0?'averageWithOvertime':'average',min,max};
      }
    }
  }
  const min = job.salary_min;
  const max = job.salary_max;
  if (min != null || max != null) return {kind:'stated',min,max};
  return null;
}

export function publicJobBody(value, lang) {
  return String(value??'').replace(/\r+\n|\r/g,'\n').split('\n').map(raw=>{
    const line = displayJobTitle(raw).replace(/\*\*(.*?)\*\*/g,'$1');
    if (!line) return '';
    if (/^(?:\*\s*)?(?:מיקום(?: המשרה)?|כתובת|location|address)\s*:/i.test(line)) {
      const location = publicJobLocation({location:line.split(':').slice(1).join(':')},lang);
      return location ? (lang==='he'?'מיקום: ':'Location: ')+location : '';
    }
    return withoutStreet(line)
      .replace(/שכר(?: בסיס)?:\s*\d[\d,.]*\s*₪ לשעה\s*\+\s*/giu,'')
      .replace(rate,lang==='he'?'הסכום החודשי לא צוין':'monthly amount unavailable')
      .replace(/\s+([,.])(?=\s|$)/g,'$1').replace(/\s{2,}/g,' ').replace(/[–—,]\s*$/g, '').trim();
  }).join('\n').replace(/\n{3,}/g,'\n\n').trim();
}
