import {unzipSync} from 'fflate';
import {brandCandidateCv} from './candidate-cv-brand.mjs';
import {load} from 'cheerio';
import {createHash} from 'node:crypto';

export const civiDigest = bytes => createHash('sha256').update(bytes).digest('hex');
const docxMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function documentText(bytes, extension) {
  if (extension === 'txt') {
    const encoding = bytes[0] === 255 && bytes[1] === 254 ? 'utf-16le'
      : bytes[0] === 254 && bytes[1] === 255 ? 'utf-16be' : 'utf-8';
    return new TextDecoder(encoding,{fatal:true}).decode(bytes).trim().split(/\r?\n/);
  }
  const archive = unzipSync(bytes,{filter:item=>item.name==='word/document.xml'&&item.originalSize<=5_242_880});
  const content = archive['word/document.xml'];
  if (!content) throw new Error('invalid_document');
  const document = new TextDecoder('utf-8',{fatal:true}).decode(content);
  if (/<!DOCTYPE/i.test(document)) throw new Error('invalid_document');
  const $ = load(document,{xmlMode:true});
  return $('w\\:p').toArray().map(p=>$(p).find('w\\:t,w\\:tab,w\\:br,w\\:cr').toArray()
    .map(node=>node.name==='w:t'?$(node).text():node.name==='w:tab'?'\t':'\n').join(''));
}

export function brandCiviCv(bytes, extension, logo) {
  return brandCandidateCv(documentText(bytes, extension), logo);
}

function jpegSize(bytes) {
  if (bytes[0]!==255 || bytes[1]!==216) throw new Error('invalid_document');
  for(let at=2; at+10<bytes.length;) {
    if(bytes[at]!==255) break;
    if(bytes[at+1]===255) {at++;continue}
    const marker=bytes[at+1], length=bytes.readUInt16BE(at+2);
    if (length<2 || at+2+length>bytes.length || marker===218) break;
    if ([192,193,194].includes(marker)) {
      const h=bytes.readUInt16BE(at+5),w=bytes.readUInt16BE(at+7),components=bytes[at+9];
      if(h&&w&&h*w<=40_000_000&&[1,3].includes(components)&&bytes[at+4]===8) return {h,w,components};
      break;
    }
    at+=2+length;
  }
  throw new Error('invalid_document');
}

export function jpegCiviDocument(bytes) {
  const {w,h,components} = jpegSize(bytes);
  const scale = Math.min(535/w,782/h,1), width=w*scale, height=h*scale;
  const command = Buffer.from(`q ${width.toFixed(3)} 0 0 ${height.toFixed(3)} ${((595-width)/2).toFixed(3)} ${((842-height)/2).toFixed(3)} cm /Image Do Q`);
  const stream = (dictionary,data) => Buffer.concat([Buffer.from(`<< ${dictionary} /Length ${data.length} >>\nstream\n`),data,Buffer.from('\nendstream')]);
  const entries = [
    '<< /Type /Catalog /Pages 2 0 R /Names << /EmbeddedFiles << /Names [(original.jpg) 6 0 R] >> >> >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Image 4 0 R >> >> /Contents 5 0 R >>',
    stream(`/Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /${components===3?'DeviceRGB':'DeviceGray'} /BitsPerComponent 8 /Filter /DCTDecode`,bytes),
    stream('',command),
    '<< /Type /Filespec /F (original.jpg) /EF << /F 7 0 R >> >>',
    stream('/Type /EmbeddedFile /Subtype /image#2Fjpeg',bytes),
  ];
  const chunks = [Buffer.from('%PDF-1.7\n')];
  let length=chunks[0].length;
  const xref = entries.map((entry,index) => {
    const offset=length;
    const object=Buffer.concat([Buffer.from(`${index+1} 0 obj\n`),Buffer.from(entry),Buffer.from('\nendobj\n')]);
    chunks.push(object);
    length+=object.length;
    return `${String(offset).padStart(10,'0')} 00000 n \n`;
  });
  chunks.push(Buffer.from(`xref\n0 ${entries.length+1}\n0000000000 65535 f \n${xref.join('')}trailer\n<< /Size ${entries.length+1} /Root 1 0 R >>\nstartxref\n${length}\n%%EOF\n`));
  return Buffer.concat(chunks);
}

export function civiDocument(bytes, extension) {
  if (extension==='jpg' || extension==='jpeg') return {bytes:jpegCiviDocument(bytes),extension:'pdf',mime:'application/pdf'};
  if (extension==='pdf' && bytes.subarray(0,5).toString()==='%PDF-') return {bytes,extension,mime:'application/pdf'};
  if (extension==='docx' || extension==='txt') {
    documentText(bytes,extension);
    return {bytes,extension,mime:extension==='docx'?docxMime:'text/plain'};
  }
  throw new Error('invalid_document');
}
