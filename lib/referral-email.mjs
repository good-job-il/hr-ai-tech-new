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
export function referralEmail({lang,jobTitle,summary,signature,presentation}){
  if(!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(presentation))throw new Error('Invalid presentation');
  const he=lang==='he', link=new URL('client-portal',website);
  link.searchParams.set('presentation',presentation);
  const title=jobTitle.replace(/\s+/g,' ').trim();
  const subject=(he?'הפניית מועמד למשרה | ':'Candidate referral | ')+title;
  const greeting=he?'שלום,':'Hello,';
  const opening=he?'העברנו לעיונך הפניית מועמד למשרת ':'We shared a candidate referral for ';
  const heading=he?'סיכום סינון ראשוני':'Initial screening summary';
  const action=he?'לצפייה בהפניה ולמתן משוב':'View referral and leave feedback';
  const closing=he?'בברכה,':'Best regards,';
  const slogan=he?'מגלים כישרון בין השורות':'Discovering talent between the lines';
  const text=[greeting,opening+title+'.',summary&&heading+'\n'+summary,action+'\n'+link.href,closing+'\n'+signature,'HR AI · '+slogan+'\n'+website].filter(Boolean).join('\n\n');
  const direction=he?'rtl':'ltr', align=he?'right':'left';
  const paragraph='<p dir="'+direction+'" align="'+align+'" style="text-align:'+align+'">';
  const html='<div dir="'+direction+'" style="font-family:Arial,sans-serif;color:#251d42;line-height:1.6">'
    +paragraph+greeting+'</p>'+paragraph+opening+'<strong>'+escape(title)+'</strong>.</p>'
    +(summary?'<h3 dir="'+direction+'" align="'+align+'" style="text-align:'+align+'">'+heading+'</h3>'+paragraph+escape(summary).replace(/\r?\n/g,'<br>')+'</p>':'')
    +'<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="'+align+'">'
    +'<table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td bgcolor="#EEE9FC" align="center" style="padding:10px 16px;border:1px solid #D7C9F8;border-radius:6px;background-color:#EEE9FC">'
    +'<a href="'+link.href+'" dir="'+direction+'" style="font-weight:bold;color:#45218D;text-decoration:underline">'+action+'</a></td></tr></table></td></tr></table>'
    +paragraph+closing+'<br>'+escape(signature)+'</p>'+brandFooter(slogan,direction)+'</div>';
  return {subject,text,html};
}
