const sentenceSegmenter = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter(undefined, { granularity: 'sentence' })
  : null;

export function candidateExperienceMatch(experience, search) {
  const phrase = search?.trim().toLowerCase();
  if (!experience || !phrase) return '';

  for (const line of experience.split(/\r?\n/)) {
    const sentences = sentenceSegmenter
      ? Array.from(sentenceSegmenter.segment(line), ({ segment }) => segment)
      : line.split(/(?<=[.!?…])\s+/);
    for (const sentence of sentences) {
      if (sentence.toLowerCase().includes(phrase)) return sentence.trim();
    }
  }

  // Phrases that span a sentence or a line can still match the stored text.
  const index = experience.toLowerCase().indexOf(phrase);
  if (index === -1) return '';
  const start = Math.max(index - 55, 0);
  const end = index + phrase.length + 55;
  return `${start > 0 ? '…' : ''}${experience.slice(start, end).trim()}${end < experience.length ? '…' : ''}`;
}
