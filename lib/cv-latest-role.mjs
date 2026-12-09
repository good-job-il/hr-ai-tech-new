const dateRange = /((?:19|20)\d{2})\s*[-–—−]\s*((?:19|20)\d{2}|present|current|היום|כיום|עד היום)/iu;
const headingSeparator = /\s+(?:[-–—−]|at|@)\s+/iu;
const bullet = /^\s*[•●▪*–-]\s*/u;

/** A clearly dated job in the experience section, with duties from that job only. */
export function latestRoleFromExperience(experience) {
  if (typeof experience !== 'string') return null;
  const jobs = [];
  for (const raw of experience.split(/\r?\n/u)) {
    const line = raw.trim();
    if (!line) continue;
    const period = bullet.test(line) ? null : dateRange.exec(line);
    if (!period) {
      jobs.at(-1)?.duties.push(line.replace(bullet,''));
      continue;
    }
    const start = Number(period[1]);
    const end = Number(period[2]) || Infinity;
    if (end < start) return null;
    const heading = line.replace(dateRange,'').trim().replace(/^[\s:|,()–—-]+|[\s:|,()–—-]+$/gu,'');
    const parts = heading.split(headingSeparator);
    const title = parts.length === 2 && parts[1] ? parts[0].trim() : '';
    jobs.push({start,end,title,duties:[]});
  }
  jobs.sort((a,b) => b.end !== a.end ? b.end-a.end : b.start-a.start);
  const [latest, second] = jobs;
  if (!latest?.title || !/^[\p{L}][\p{L}\p{N} /"'׳״’()+.-]{1,119}$/u.test(latest.title) ||
      (second && second.end === latest.end && second.start === latest.start)) return null;
  const details = latest.duties.filter(Boolean).join('\n');
  if (!/\p{L}/u.test(details) || details.length > 4000) return null;
  return {title:latest.title,details};
}

export function isOriginalResumeLabel(label) {
  if (typeof label !== 'string') return false;
  return /קורות חיים|קו[״"׳' ]?ח|\br[eé]sum[eé]\b|\bcurriculum vitae\b|\bcv\b/iu.test(label)
    && !/ממותג|branded/iu.test(label);
}
