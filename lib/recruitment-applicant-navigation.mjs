/** @typedef {{id:string;manual?:boolean;status:string}} Applicant */

/** @param {{id:string,manual?:boolean}} row */
export function applicantKey(row) {
  return (row.manual?'placement:':'application:')+row.id;
}

/**
 * @template {Applicant} Row
 * @param {Row[]} rows
 * @param {string} currentKey
 * @param {ReadonlySet<string>} visited
 * @param {string[] | undefined} remainingBeforeMove
 * @returns {Row | undefined}
 */
export function nextApplicant(rows,currentKey,visited,remainingBeforeMove) {
  if(remainingBeforeMove) {
    // Keep the remainder of the same pass when a stage change moves the open card.
    const remainder=new Set(remainingBeforeMove);
    return rows.find(row=>remainder.has(applicantKey(row))&&!visited.has(applicantKey(row)));
  }
  const index=rows.findIndex(row=>applicantKey(row)===currentKey);
  return index<0?undefined:rows.slice(index+1).find(row=>!visited.has(applicantKey(row)));
}
