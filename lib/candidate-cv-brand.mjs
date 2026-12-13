import {zipSync, strToU8} from 'fflate';

const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const relationship = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageRelationship = 'http://schemas.openxmlformats.org/package/2006/relationships';
const namespaces = `xmlns:w="${word}" xmlns:r="${relationship}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"`;
const xml = value => value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

function run(value, {size=22, color='111A38', bold=false, rtl=false}={}) {
  return `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>${bold?'<w:b/><w:bCs/>':''}<w:color w:val="${color}"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/>${rtl?'<w:rtl/>':''}</w:rPr>${
    value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').split(/(\n|\t)/).map((part)=>
      part==='\n'?'<w:br/>':part==='\t'?'<w:tab/>':`<w:t xml:space="preserve">${xml(part)}</w:t>`).join('')
  }</w:r>`;
}

function footerCell(width, content, rtl=false) {
  return `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/><w:shd w:fill="F1EBFC"/><w:vAlign w:val="center"/></w:tcPr>
    <w:p><w:pPr><w:bidi w:val="0"/><w:spacing w:before="0" w:after="0"/><w:jc w:val="${rtl?'right':'left'}"/></w:pPr>${content}</w:p>
  </w:tc>`;
}

export function brandCandidateCv(lines, logo) {
  if (lines.length>1200 || !lines.some(line=>line.trim()) || lines.join('').length>150_000) throw new Error('invalid_document');
  const rtl = /[\u0590-\u08ff]/.test(lines.join(''));
  const body = lines.filter(line=>line.trim()).map((line,index)=>`<w:p><w:pPr>${rtl?'<w:bidi/><w:jc w:val="left"/>':''}<w:spacing w:after="${index===0?135:60}" w:line="260" w:lineRule="auto"/></w:pPr>${run(line,index===0?{size:29,bold:true}:{})}</w:p>`).join('');
  const logoRun = '<w:r><w:drawing><wp:inline><wp:extent cx="228600" cy="228600"/><wp:docPr id="1" name="HR AI"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="HR AI"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="brandImage"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="228600" cy="228600"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
  const website = '<w:hyperlink r:id="brandLink">' + run('hr-',{size:26,bold:true}) +
    run('ai',{size:26,bold:true,color:'683CE8'}) + run('.tech',{size:26,bold:true}) + '</w:hyperlink>';
  const slogan = run('מגלים כישרון בין השורות',{size:30,color:'5434A4',bold:true,rtl:true});
  const columns = [580,2500,6444];
  const footer = `<w:ftr ${namespaces}>
    <w:tbl><w:tblPr><w:bidiVisual w:val="0"/><w:tblW w:w="9524" w:type="dxa"/><w:jc w:val="left"/><w:tblInd w:w="0" w:type="dxa"/>
      <w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="70" w:type="dxa"/><w:left w:w="65" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/><w:right w:w="65" w:type="dxa"/></w:tblCellMar>
    </w:tblPr><w:tblGrid>${columns.map(width=>`<w:gridCol w:w="${width}"/>`).join('')}</w:tblGrid>
      <w:tr><w:trPr><w:cantSplit/></w:trPr>
        ${footerCell(columns[0],logoRun)}
        ${footerCell(columns[1],website)}
        ${footerCell(columns[2],slogan,true)}
      </w:tr>
    </w:tbl>
    <w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>
  </w:ftr>`;
  const borders = ['top','left','bottom','right'].map((side,i)=>`<w:${side} w:val="single" w:sz="10" w:space="16" w:color="${i<2?'7944E8':'4B6DEB'}"/>`).join('');
  const main = `<w:document ${namespaces}><w:body>${body}<w:sectPr><w:footerReference w:type="default" r:id="brandFooter"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1049" w:right="1191" w:bottom="1550" w:left="1191" w:header="540" w:footer="600" w:gutter="0"/><w:pgBorders w:offsetFrom="page">${borders}</w:pgBorders></w:sectPr></w:body></w:document>`;
  const rels = (entries) => `<Relationships xmlns="${packageRelationship}">${entries}</Relationships>`;
  const rel = (id,type,target,external=false) => `<Relationship Id="${id}" Type="${relationship}/${type}" Target="${target}"${external?' TargetMode="External"':''}/>`;
  const types = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>';
  return zipSync({
    '[Content_Types].xml':strToU8(types),
    '_rels/.rels':strToU8(rels(rel('main','officeDocument','word/document.xml'))),
    'word/document.xml':strToU8(main),
    'word/_rels/document.xml.rels':strToU8(rels(rel('brandFooter','footer','footer1.xml'))),
    'word/footer1.xml':strToU8(footer),
    'word/_rels/footer1.xml.rels':strToU8(rels(rel('brandImage','image','media/hr-ai.png')+
      rel('brandLink','hyperlink','https://www.hr-ai.tech/',true))),
    'word/media/hr-ai.png':logo,
  },{mtime:new Date('2020-01-01T00:00:00Z')});
}
