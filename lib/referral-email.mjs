const website='https://www.hr-ai.tech/';
function escape(value){
  return value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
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
  const footer=he?'נשלח באמצעות HR AI, מערכת הגיוס שמרכזת הפניות ומשוב במקום אחד.':'Sent with HR AI, where hiring teams manage referrals and feedback.';
  const text=[greeting,opening+title+'.',summary&&heading+'\n'+summary,action+'\n'+link.href,closing+'\n'+signature,footer+'\n'+website].filter(Boolean).join('\n\n');
  const html='<div dir="'+(he?'rtl':'ltr')+'" style="font-family:Arial,sans-serif;color:#251d42;line-height:1.6">'
    +'<p>'+greeting+'</p><p>'+opening+'<strong>'+escape(title)+'</strong>.</p>'
    +(summary?'<h3>'+heading+'</h3><p>'+escape(summary).replace(/\r?\n/g,'<br>')+'</p>':'')
    +'<p><a href="'+link.href+'" style="display:inline-block;background:#5635a9;border-radius:6px;color:#fff;padding:10px 16px;text-decoration:none">'+action+'</a></p>'
    +'<p>'+closing+'<br>'+escape(signature)+'</p><p style="font-size:13px;color:#57526a">'+footer+'<br><a href="'+website+'" dir="ltr">'+website+'</a></p></div>';
  return {subject,text,html};
}
