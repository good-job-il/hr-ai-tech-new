export const employerPoolPeriods = [0,7,30];
export const employerPoolPageSizes = [20,50];

export function sourcePeriodStart(days, now = new Date()) {
  if (!days) return '';
  const date = new Date(now);
  date.setUTCDate(date.getUTCDate() - (days - 1));
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit',
  }).format(date);
}

export function employerPoolResultFilters(input, jobTitle, now = new Date()) {
  const period = input?.period ?? 0;
  const size = input?.size ?? 20;
  const sort = input?.sort ?? 'default';
  if (!employerPoolPeriods.includes(period) || !employerPoolPageSizes.includes(size)) return null;
  if (sort !== 'default' && sort !== 'recent' && (sort !== 'relevance' || !jobTitle)) return null;
  return {
    source_updated_since:sourcePeriodStart(period,now),
    sort_by:sort === 'recent' ? 'source_updated_at' : sort === 'relevance' ? 'relevance' : 'created_at',
    sort_direction:sort === 'default' ? 'asc' : 'desc',
    page_size:String(size),
  };
}
