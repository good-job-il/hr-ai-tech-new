export async function organizationDocumentText(file: Blob, {omitLegacyBrand = false} = {}): Promise<string> {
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
  const paragraphs=Array.from(doc.getElementsByTagNameNS(word, 'p'));
  const relationship='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const legacyBrand=omitLegacyBrand?Array.from(doc.getElementsByTagNameNS(word, 'hyperlink'))
    .find(link=>link.getAttributeNS(relationship,'id')==='brandLink'&&link.textContent?.trim()==='hr-ai.tech')
    ?.closest('w\\:tbl'):undefined;
  return Array.from(paragraphs.filter(paragraph=>!legacyBrand?.contains(paragraph)), paragraph =>
    Array.from(paragraph.getElementsByTagNameNS(word, '*'), node => {
      if (node.localName === 't') return node.textContent ?? '';
      if (node.localName === 'tab') return '\t';
      if (node.localName === 'br' || node.localName === 'cr') return '\n';
      return '';
    }).join('')
  ).join('\n');
}
