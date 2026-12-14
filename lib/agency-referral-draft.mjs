import {referralEmail} from './referral-email.mjs';

export function safeAgencyLogo(value){
  if(typeof value!=='string'||!value||value.length>1000||/\s/.test(value))return '';
  try{
    const url=new URL(value);
    return url.protocol==='https:'&&!url.username&&!url.password?url.href:'';
  }catch{return ''}
}

export function agencyReferralDraft(context,{lang,presentation,screeningDate,opinion,guestLink='',previewOnly=false}){
  if(typeof screeningDate!=='string'||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(screeningDate)||
      !Number.isFinite(Date.parse(screeningDate))||new Date(screeningDate).toISOString().slice(0,10)!==screeningDate||
      typeof opinion!=='string'||opinion.length>4000)throw Error('REFERRAL_DETAILS_REQUIRED');
  const he=lang==='he';
  const candidate=context.anonymous
    ?[he?'מועמד אנונימי':'Anonymous candidate']
    :[context.candidate_name,context.candidate_headline,context.candidate_city].filter(Boolean);
  return referralEmail({lang,presentation,jobTitle:context.job_title,recipientName:context.recipient_name,
    summary:context.summary,screeningDate,opinion:opinion.trim(),candidate,
    signature:context.recruiter_name||(he?'צוות הגיוס':'Recruitment team'),
    signatureDetails:[context.recruiter_title,context.agency_name,context.recruiter_phone].filter(Boolean),
    agencyLogo:safeAgencyLogo(context.agency_logo),guestLink,previewOnly});
}
