const website='https://www.hr-ai.tech/';
function escape(value){
  return value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}
function brandFooter(slogan, direction){
  // Outlook preserves the physical column order and vertical alignment of table cells.
  return '<table role="presentation" dir="ltr" width="100%" cellspacing="0" cellpadding="0" border="0" style="border:1px solid #E2DBF8;border-top:2px solid #7944E8;background-color:#FFFFFF">'
    +'<tr><td width="36" valign="middle" style="padding:9px 0 9px 8px">'
    +'<img src="'+website+'brand-hr-v1.png" alt="HR AI" width="32" height="32" style="display:block;border:0"></td>'
    +'<td valign="middle" align="left" style="padding:9px 4px;font-family:Arial,sans-serif;font-size:12px;font-weight:bold">'
    +'<a href="'+website+'" dir="ltr" style="color:#5434A4;text-decoration:underline">'+website+'</a></td>'
    +'<td valign="middle" align="right" dir="'+direction+'" style="padding:9px 8px 9px 4px;font-family:Arial,sans-serif;font-size:14px;font-weight:bold;color:#5434A4">'+slogan+'</td></tr></table>';
}
export function referralEmail({lang,jobTitle,summary,signature,presentation,recipientName='',screeningDate='',opinion='',candidate=[],signatureDetails=[],agencyLogo='',guestLink='',previewOnly=false}){
  if(!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(presentation))throw new Error('Invalid presentation');
  const he=lang==='he', link=new URL('client-portal',website);
  link.searchParams.set('presentation',presentation);
  const title=jobTitle.replace(/\s+/g,' ').trim();
  const subject=(he?'הפניית מועמד למשרה | ':'Candidate referral | ')+title;
  const greeting=(he?'שלום':'Hello')+(recipientName?' '+recipientName:'')+',';
  const opening=he?'לעיונך הפניית מועמד למשרת ':'Please review the candidate referral for ';
  const heading=(he?'סיכום סינון ראשוני':'Initial screening summary')+(screeningDate?' · '+screeningDate.split('-').reverse().join('/'):'');
  const detailsHeading=he?'פרטי המועמד':'Candidate details', opinionHeading=he?'חוות דעת לשיתוף':'Recruiter assessment';
  const signatureLines=[signature,...signatureDetails];
  const sections=[[detailsHeading,candidate.join('\n')],[heading,summary],[opinionHeading,opinion]].filter(([,body])=>body);
  const action=guestLink?(he?'לצפייה בהפניה':'View referral'):(he?'לצפייה בהפניה ולמתן משוב':'View referral and leave feedback');
  const destination=previewOnly?'':guestLink||link.href;
  const closing=he?'בברכה,':'Best regards,';
  const slogan=he?'מגלים כישרון בין השורות':'Discovering talent between the lines';
  const text=[greeting,opening+title+'.',...sections.map(([label,body])=>label+'\n'+body),...(destination?[action+'\n'+destination]:[]),closing+'\n'+signatureLines.join('\n'),'HR AI · '+slogan+'\n'+website].join('\n\n');
  const direction=he?'rtl':'ltr', align=he?'right':'left';
  const paragraph='<p dir="'+direction+'" align="'+align+'" style="text-align:'+align+'">';
  const html='<div dir="'+direction+'" style="font-family:Arial,sans-serif;color:#251d42;line-height:1.6">'
    +paragraph+escape(greeting)+'</p>'+paragraph+opening+'<strong>'+escape(title)+'</strong>.</p>'
    +sections.map(([label,body])=>'<h3 dir="'+direction+'" align="'+align+'" style="text-align:'+align+'">'+escape(label)+'</h3>'+paragraph+escape(body).replace(/\r?\n/g,'<br>')+'</p>').join('')
    +(destination?'<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="'+align+'">'
    +'<table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td bgcolor="#EEE9FC" align="center" style="padding:10px 16px;border:1px solid #D7C9F8;border-radius:6px;background-color:#EEE9FC">'
    +'<a href="'+escape(destination)+'" dir="'+direction+'" style="font-weight:bold;color:#45218D;text-decoration:underline">'+action+'</a></td></tr></table></td></tr></table>':'')
    +paragraph+closing+'<br>'+signatureLines.map(escape).join('<br>')+'</p>'+(agencyLogo?paragraph+'<img src="'+escape(agencyLogo)+'" alt="'+(he?'לוגו חברת ההשמה':'Recruitment agency logo')+'" width="100" style="max-width:100px;height:auto"></p>':'')+brandFooter(slogan,direction)+'</div>';
  return {subject,text,html};
}
