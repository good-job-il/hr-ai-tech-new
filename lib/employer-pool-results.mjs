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


export function savedEmployerPoolFilters(criteria, options) {
  const order = employerPoolResultFilters(options,criteria.jobTitle);
  if (!order) return null;
  const {source_updated_since,...sortAndSize} = order;
  return {
    employer_pool_search:'true', company:criteria.company, company_scope:'previous',
    city:criteria.city, job_title:criteria.jobTitle, pool:'all',
    source_rolling_days:String(options.period), ...sortAndSize,
  };
}

export function resolveSavedPoolFilters(filters, now = new Date()) {
  const {source_rolling_days,employer_pool_search,...active} = filters;
  const period = Number(source_rolling_days);
  return employer_pool_search==='true' && employerPoolPeriods.includes(period)
    ? {...active,source_updated_since:sourcePeriodStart(period,now)}
    : active;
}

export function validPoolBaseline(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/u.test(value)) return false;
  return Number.isFinite(Date.parse(value));
}
