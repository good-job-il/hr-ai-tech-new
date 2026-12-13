export const boardNames = Object.freeze({alljobs:'AllJobs', drushim:'דרושים', jobmaster:'JobMaster', jobsai:'JOBSAI'});
export const whatsappSource = 'whatsapp';

export function applicationSourceLabel(code, lang) {
  if (code === whatsappSource) return lang === 'he' ? 'וואטסאפ' : 'WhatsApp';
  if (code === 'drushim' || code === 'דרושים') return lang === 'he' ? 'דרושים' : 'Drushim';
  return Object.hasOwn(boardNames, code) ? boardNames[code] : code;
}

export function jobApplicationSource(job, locationHref) {
  const params = new URL(locationHref).searchParams;
  if (!job.external && params.get('job') === job.id && params.get('channel') === whatsappSource) {
    return whatsappSource;
  }
  return null;
}

export function mergeJobSourceRows(applications, placements, matches) {
  const visibleApplications = new Map(applications.map(application => [application.id, application]));
  const visiblePlacements = new Map(placements.map(placement => [placement.id, placement]));
  const guestApplicationsByPlacement = new Map();
  const linkedPlacements = new Map();
  for (const match of matches) {
    const app = visibleApplications.get(match.application_id);
    const placement = visiblePlacements.get(match.placement_id);
    if (!app || !placement || app.source_code !== whatsappSource ||
        app.job?.id !== placement.job_id || !placement.board_sources?.includes('jobsai')) continue;
    linkedPlacements.set(app.id, placement.id);
    const guestIds = guestApplicationsByPlacement.get(placement.id) ?? [];
    if (app.guest_email && !guestIds.includes(app.id)) guestIds.push(app.id);
    guestApplicationsByPlacement.set(placement.id, guestIds);
  }
  return {
    applications: applications.filter(app => !linkedPlacements.has(app.id)),
    placements: placements.map(placement => {
      const guestApplicationIds = guestApplicationsByPlacement.get(placement.id);
      return guestApplicationIds ? {...placement,
        board_sources:[...new Set([...placement.board_sources, whatsappSource])],
        guestApplicationIds} : placement;
    }),
    linkedPlacements,
  };
}
