import {unzipSync, zipSync, strToU8} from 'fflate';
import {load} from 'cheerio';
import {createHash} from 'node:crypto';

export const civiDigest = bytes => createHash('sha256').update(bytes).digest('hex');
const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const relationship = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageRelationship = 'http://schemas.openxmlformats.org/package/2006/relationships';
const docxMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const xml = value => value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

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

function run(value, {size=22, color='111A38', bold=false}={}) {
  return `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>${bold?'<w:b/><w:bCs/>':''}<w:color w:val="${color}"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr>${
    value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').split(/(\n|\t)/).map((part)=>
      part==='\n'?'<w:br/>':part==='\t'?'<w:tab/>':`<w:t xml:space="preserve">${xml(part)}</w:t>`).join('')
  }</w:r>`;
}

export function brandCiviCv(bytes, extension, logo) {
  const lines = documentText(bytes, extension);
  if (lines.length>1200 || !lines.some(line=>line.trim()) || lines.join('').length>150_000) throw new Error('invalid_document');
  const rtl = /[\u0590-\u08ff]/.test(lines.join(''));
  const body = lines.filter(line=>line.trim()).map((line,index)=>`<w:p><w:pPr>${rtl?'<w:bidi/><w:jc w:val="left"/>':''}<w:spacing w:after="${index===0?135:60}" w:line="260" w:lineRule="auto"/></w:pPr>${run(line,index===0?{size:29,bold:true}:{})}</w:p>`).join('');
  const logoRun = '<w:r><w:drawing><wp:inline><wp:extent cx="228600" cy="228600"/><wp:docPr id="1" name="HR AI"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="HR AI"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="brandImage"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="228600" cy="228600"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
  const footer = `<w:tbl><w:tblPr><w:tblpPr w:horzAnchor="page" w:vertAnchor="page" w:tblpX="1193" w:tblpY="15430"/><w:tblW w:w="10347" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="2900"/><w:gridCol w:w="7447"/></w:tblGrid><w:tr>
    <w:tc><w:tcPr><w:tcW w:w="2900" w:type="dxa"/><w:shd w:fill="F1EBFC"/><w:vAlign w:val="center"/></w:tcPr><w:p><w:pPr><w:bidi w:val="0"/><w:jc w:val="left"/></w:pPr>${logoRun}<w:hyperlink r:id="brandLink">${run('  hr-',{size:26,bold:true})}${run('ai',{size:26,bold:true,color:'683CE8'})}${run('.tech',{size:26,bold:true})}</w:hyperlink></w:p></w:tc>
    <w:tc><w:tcPr><w:tcW w:w="7447" w:type="dxa"/><w:shd w:fill="F1EBFC"/><w:vAlign w:val="center"/></w:tcPr><w:p><w:pPr><w:bidi/><w:jc w:val="left"/></w:pPr>${run('מגלים כישרון בין השורות',{size:26,color:'5434A4',bold:true})}</w:p></w:tc></w:tr></w:tbl>`;
  const borders = ['top','left','bottom','right'].map((side,i)=>`<w:${side} w:val="single" w:sz="10" w:space="16" w:color="${i<2?'7944E8':'4B6DEB'}"/>`).join('');
  const main = `<w:document xmlns:w="${word}" xmlns:r="${relationship}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${body}${footer}<w:p/><w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1049" w:right="1191" w:bottom="1550" w:left="1191" w:header="540" w:footer="600" w:gutter="0"/><w:pgBorders w:offsetFrom="page">${borders}</w:pgBorders></w:sectPr></w:body></w:document>`;
  const rels = (entries) => `<Relationships xmlns="${packageRelationship}">${entries}</Relationships>`;
  const rel = (id,type,target,external=false) => `<Relationship Id="${id}" Type="${relationship}/${type}" Target="${target}"${external?' TargetMode="External"':''}/>`;
  const types = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
  return zipSync({
    '[Content_Types].xml':strToU8(types),
    '_rels/.rels':strToU8(rels(rel('main','officeDocument','word/document.xml'))),
    'word/document.xml':strToU8(main),
    'word/_rels/document.xml.rels':strToU8(rels(rel('brandImage','image','media/hr-ai.png')+
      rel('brandLink','hyperlink','https://www.hr-ai.tech/',true))),
    'word/media/hr-ai.png':logo,
  },{mtime:new Date('2020-01-01T00:00:00Z')});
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
