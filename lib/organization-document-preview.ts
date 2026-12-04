export async function organizationDocumentText(file: Blob): Promise<string> {
  if (file.type === 'text/plain') {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le'
      : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
    return new TextDecoder(encoding, {fatal: true}).decode(bytes);
  }

  const {unzipSync} = await import('fflate');
  const contents = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: entry => entry.name === 'word/document.xml' && entry.originalSize <= 5_242_880,
  });
  const content = contents['word/document.xml'];
  if (!content) throw new Error('DOCUMENT_PREVIEW_UNAVAILABLE');
  const xml = new TextDecoder('utf-8', {fatal: true}).decode(content);
  if (/<!DOCTYPE/i.test(xml)) throw new Error('DOCUMENT_PREVIEW_UNAVAILABLE');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('DOCUMENT_PREVIEW_UNAVAILABLE');
  const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  return Array.from(doc.getElementsByTagNameNS(word, 'p'), paragraph =>
    Array.from(paragraph.getElementsByTagNameNS(word, '*'), node => {
      if (node.localName === 't') return node.textContent ?? '';
      if (node.localName === 'tab') return '\t';
      if (node.localName === 'br' || node.localName === 'cr') return '\n';
      return '';
    }).join('')
  ).join('\n');
}
