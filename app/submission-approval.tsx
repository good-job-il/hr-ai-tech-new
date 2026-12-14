'use client';
import {agencyReferralDraft,safeAgencyLogo} from '../lib/agency-referral-draft.mjs';
import {useEffect,useState} from 'react';import {db} from '../lib/supabase';import {useCapabilities} from '../lib/workspace-permissions';
type ReferralContext={anonymous:boolean;job_title:string;summary:string;agency_logo:string;recruiter_name:string;recruiter_title:string;agency_name:string;recruiter_phone:string;recipient_name:string;candidate_name?:string;candidate_headline?:string;candidate_city?:string};
type OutlookReview={recipient:string;subject:string;text:string;fingerprint:string};
type OutlookReply={id:string;submission_id:string;body:string;received_at:string};
type Submission={id:string;status:string;created_at:string;review_note:string;sent_at:string|null};
export default function SubmissionApproval({placement,org,lang}:{placement:string;org:string;lang:'he'|'en'}){const [email,setEmail]=useState<{context:ReferralContext;presentation:string}|null>(null);const [settings,SETTINGS]=useState<{logo:string;can_manage:boolean}|null>(null),[logo,LOGO]=useState(''),[screeningDate,SCREENING]=useState(''),[opinion,OPINION]=useState(''),[approved,APPROVED]=useState(false);const [outlook,OUTLOOK]=useState<OutlookReview|null>(null),[replies,REPLIES]=useState<OutlookReply[]>([]);const tr=(a:string,b:string)=>lang==='he'?a:b,cap=useCapabilities(org);const [reviewed,REVIEW]=useState(false),[anonymous,ANON]=useState(false),[policyReady,READY]=useState(false),[preview,PREVIEW]=useState<string|null>(null),[rows,R]=useState<Submission[]>([]),[documents,DOCS]=useState<{id:string;label:string}[]>([]),[document,DOC]=useState(''),[summary,SUM]=useState(''),[note,N]=useState(''),[confirm,C]=useState(false),[busy,B]=useState(false),[message,M]=useState('');async function load(){READY(false);const policy=await db!.rpc('placement_sharing_policy',{placement});if(!policy.error){ANON(policy.data.anonymous);READY(true)}const docs=await db!.rpc('placement_share_documents',{placement});if(!docs.error)DOCS(docs.data??[]);const r=await db!.from('candidate_submissions').select('id,status,created_at,review_note,sent_at').eq('placement_id',placement).order('created_at',{ascending:false});if(r.error)M(tr('טעינת האישורים נכשלה','Unable to load approvals'));else R(r.data??[]);const reply=await db!.rpc('outlook_replies_for_placement',{placement});if(!reply.error)REPLIES(reply.data??[])}useEffect(()=>{setEmail(null);OUTLOOK(null);REPLIES([]);SCREENING('');OPINION('');APPROVED(false);REVIEW(false);SUM('');DOC('');PREVIEW(null);void load()},[placement]);async function run(fn:()=>PromiseLike<{error:unknown}>){B(true);M('');const r=await fn();B(false);if(r.error){const code=(r.error as {message?:string}).message??'';M(code.includes('IDENTIFIER_IN_ANONYMOUS')?tr('הסיכום כולל פרט מזהה. הסר שמות, פרטי קשר ומיקום לפני השיתוף.','The summary contains identifying information. Remove names, contact details and location before sharing.'):tr('הפעולה נחסמה או נכשלה. נדרשת הרשאה ומצב תקין.','Action blocked or failed. Valid permission and status required.'));}else{C(false);PREVIEW(null);N('');await load();M(tr('העדכון נשמר ביומן','Update recorded in the audit log'))}}
useEffect(()=>{
 let active=true;SETTINGS(null);LOGO('');
 void db!.rpc('agency_referral_settings',{org}).then(result=>{
   if(active&&!result.error&&result.data){SETTINGS(result.data);LOGO(result.data.logo)}
 });
 return()=>{active=false};
},[org]);
let draft:ReturnType<typeof agencyReferralDraft>|null=null;
if(email&&screeningDate){
 try{draft=agencyReferralDraft(email.context,{lang,presentation:email.presentation,screeningDate,opinion,previewOnly:true})}catch{}
}
async function saveLogo(){
 const value=safeAgencyLogo(logo.trim());
 if(logo.trim()&&!value){M(tr('יש להזין כתובת HTTPS תקינה ללוגו.','Enter a valid HTTPS URL for the logo.'));return}
 B(true);M('');
 try{
   const result=await db!.rpc('save_agency_referral_logo',{org,logo:value});
   if(result.error)throw result.error;
   SETTINGS(previous=>previous?{...previous,logo:value}:previous);LOGO(value);
   setEmail(previous=>previous?{...previous,context:{...previous.context,agency_logo:value}}:previous);
   OUTLOOK(null);APPROVED(false);
   M(tr('לוגו חברת ההשמה נשמר.','Agency logo saved.'));
 }catch{M(tr('לא ניתן לשמור את הלוגו.','Could not save the logo.'))}finally{B(false)}
}
async function outlookRequest(action:'preview'|'send'){
 if(!email||!draft||!approved||busy)return;
 B(true);M('');
 try{
  const {data}=await db!.auth.getSession();
  if(!data.session)throw Error('NOT_AUTHENTICATED');
  const result=await fetch('/api/outlook/referral',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token},
   body:JSON.stringify({presentation:email.presentation,lang,action,screeningDate,opinion,approved,...(action==='send'?outlook:null)})});
  const dataOut=await result.json();
  if(!result.ok)throw Error(dataOut.error);
  if(action==='preview')OUTLOOK(dataOut as OutlookReview);
  else{OUTLOOK(null);M(tr('Outlook קיבל את ההודעה לשליחה.','Outlook accepted the email for sending.'))}
 }catch(e){
  const code=e instanceof Error?e.message:'';
  if(action==='send')OUTLOOK(null);
  M(code==='OUTLOOK_NOT_CONNECTED'||code==='OUTLOOK_AUTH_REQUIRED'?tr('תיבת Outlook עדיין אינה מחוברת לשליחה.','The Outlook mailbox is not connected for sending.'):
    code==='ALREADY_REQUESTED'||code==='DELIVERY_UNKNOWN_DO_NOT_RESEND'?tr('כבר התקבלה בקשת שליחה. בדקו ב־Outlook לפני ניסיון נוסף.','A send was already requested. Check Outlook before trying again.'):
    tr('לא ניתן להשלים את השליחה. בדקו את ההפניה ואת נמען הלקוח.','Unable to complete sending. Check the referral and its recipient.'));
 }finally{B(false)}
}
return <section className="detailPanel"><h3>{tr('אישור שליחת מועמד','Candidate submission approval')}</h3><p className="muted">{tr('לאחר אישור ניתן לשתף פרטי מועמד בפורטל הלקוח המשויך למשרה. אם תיבת Outlook מחוברת, אפשר לבדוק את הנמען ולשלוח מייל ממותג מכאן. אפשר גם לתעד שליחה ידנית שבוצעה.','When Outlook is connected, review the recipient and send the branded referral here. An authorized manual send can also be recorded.')}</p>{!rows.some(r=>r.status!=='rejected')&&<button disabled={busy} onClick={()=>void run(()=>db!.rpc('request_candidate_submission',{placement}))}>{tr('בקשת אישור לשליחה','Request submission approval')}</button>}{rows.map(r=><article key={r.id}><p>{({pending:tr('ממתין לאישור','Pending approval'),approved:tr('מאושר לשליחה ידנית','Approved for manual submission'),rejected:tr('הבקשה נדחתה','Request rejected'),sent:tr('נשלח / שותף','Sent / shared')} as Record<string,string>)[r.status]}</p>{r.review_note&&<p dir="auto">{r.review_note}</p>}{r.status==='pending'&&cap.can('approvals.manage')&&<><label>{tr('הערת החלטה','Decision note')}<textarea maxLength={2000} value={note} onChange={e=>N(e.target.value)}/></label><button disabled={busy} onClick={()=>void run(()=>db!.rpc('decide_candidate_submission',{submission:r.id,approve:true,note}))}>{tr('אישור','Approve')}</button><button disabled={busy} onClick={()=>void run(()=>db!.rpc('decide_candidate_submission',{submission:r.id,approve:false,note}))}>{tr('דחייה','Reject')}</button></>}{['approved','sent'].includes(r.status)&&<>{anonymous&&<p role="note">{tr('לקוח זה מקבל מועמדים ללא זיהוי. פרטים אישיים וקו״ח מקוריים לא ישותפו. יש לבדוק שהסיכום המקצועי אינו מזהה את המועמד.','Anonymous sharing: personal details and original CV are withheld. Review the professional summary for identifying information.')}</p>}<label>{tr('סיכום מקצועי לשיתוף — ללא הערות פנימיות','Professional summary for sharing — no internal notes')}<textarea value={summary} maxLength={4000} onChange={e=>{SUM(e.target.value);PREVIEW(null)}}/></label>{anonymous&&<label className="taskRow"><input type="checkbox" checked={reviewed} onChange={e=>{REVIEW(e.target.checked);PREVIEW(null)}}/>{tr('בדקתי שהסיכום אינו מכיל פרטים מזהים','I reviewed the summary and removed identifying details')}</label>}{!anonymous&&<label>{tr('מסמך לשיתוף — בחירה מפורשת','Document to share — explicit selection')}<select value={document} onChange={e=>{DOC(e.target.value);PREVIEW(null)}}><option value="">{tr('ללא מסמך','No document')}</option>{documents.map(d=><option key={d.id} value={d.id}>{d.label}</option>)}</select></label>}<button type="button" disabled={busy||!policyReady||(anonymous&&!reviewed)} onClick={()=>PREVIEW(r.id)}>{tr('תצוגה לפני שיתוף','Preview before sharing')}</button>
{preview===r.id&&<section className="jobEditorPreview">
 <h4>{tr('המידע שיוצג בפורטל הלקוח','Information shown in the client portal')}</h4>
 <p>{anonymous?tr('שם המשרה, כינוי אנונימי והסיכום המקצועי.','Job title, anonymous label and professional summary.'):tr('שם המשרה, שם המועמד והפרטים המקצועיים המותרים בכרטיס.','Job title, candidate name and the permitted professional profile details.')}</p>
 {summary.trim()&&<p className="prewrap" dir="auto">{summary.trim()}</p>}
 <p>{!anonymous&&document?documents.find(d=>d.id===document)?.label:tr('ללא מסמך מצורף','No document attached')}</p>
 <div className="workflowActions"><button type="button" onClick={()=>PREVIEW(null)} disabled={busy}>{tr('חזרה לעריכה','Back to editing')}</button>
 <button className="gradientButton" disabled={busy||!policyReady||(anonymous&&!reviewed)} onClick={()=>void run(async()=>{
   const result=await db!.rpc('share_candidate_portal',{submission:r.id,professional_summary:summary,document:anonymous?null:document||null,anonymous_reviewed:reviewed});
   if(!result.error&&typeof result.data==='string'){
     const context=await db!.rpc('outlook_referral_context',{presentation:result.data});
     OUTLOOK(null);APPROVED(false);
     setEmail(context.error||!context.data?null:{presentation:result.data,context:context.data});
   }
   return result;
 })}>{tr('אישור שיתוף בפורטל הלקוח','Confirm sharing in the client portal')}</button></div>
</section>}</>}{r.status==='approved'&&<><label className="taskRow"><input type="checkbox" checked={confirm} onChange={e=>C(e.target.checked)}/>{tr('ביצעתי שליחה ידנית מותרת ואני מבקש/ת לתעד אותה','I completed an authorized manual submission and want to record it')}</label><button disabled={busy||!confirm} onClick={()=>void run(()=>db!.rpc('record_candidate_sent',{submission:r.id}))}>{tr('תיעוד השליחה שבוצעה','Record completed submission')}</button></>}{replies.filter(reply=>reply.submission_id===r.id).map(reply=><section key={reply.id}><h4>{tr('תשובת לקוח מ־Outlook','Client reply from Outlook')}</h4><p className="prewrap" dir="auto">{reply.body}</p><small>{new Date(reply.received_at).toLocaleString(lang)}</small></section>)}{r.sent_at&&<small>{new Date(r.sent_at).toLocaleString(lang)}</small>}</article>)} {settings?.can_manage&&<details>
   <summary>{tr('לוגו חברת ההשמה במיילים','Agency logo in referral emails')}</summary>
   <label>{tr('כתובת ציבורית ללוגו (HTTPS)','Public logo URL (HTTPS)')}<input type="url" dir="ltr" maxLength={1000} value={logo} onChange={e=>LOGO(e.target.value)}/></label>
   <button type="button" disabled={busy} onClick={()=>void saveLogo()}>{tr('שמירת לוגו','Save logo')}</button>
 </details>}
 {email&&<section className="detailPanel">
 <h4>{tr('מייל הפניה ללקוח','Client referral email')}</h4>
 <label>{tr('תאריך הסינון הראשוני','Initial screening date')}<input type="date" value={screeningDate} onChange={e=>{SCREENING(e.target.value);APPROVED(false);OUTLOOK(null)}}/></label>
 <label>{tr('חוות דעת מאושרת לשיתוף','Assessment approved for sharing')}<textarea maxLength={4000} value={opinion} onChange={e=>{OPINION(e.target.value);APPROVED(false);OUTLOOK(null)}}/></label>
 <label className="taskRow"><input type="checkbox" checked={approved} onChange={e=>{APPROVED(e.target.checked);OUTLOOK(null)}}/>{email.context.anonymous?tr('בדקתי שאין במייל פרטים מזהים','I checked that the email contains no identifying details'):tr('בדקתי את פרטי המייל ואישרתי את חוות הדעת לשיתוף','I checked the email and approved the assessment for sharing')}</label>
 {draft&&<><p dir="auto">{draft.subject}</p><p className="prewrap" dir="auto">{draft.text}</p></>}
 <button type="button" disabled={busy||!draft||!approved} onClick={()=>void outlookRequest('preview')}>{tr('בדיקת הנמען לפני שליחה ב־Outlook','Review recipient before sending in Outlook')}</button>
 {outlook&&<section className="jobEditorPreview">
   <p dir="ltr">{outlook.recipient}</p><p dir="auto">{outlook.subject}</p><p className="prewrap" dir="auto">{outlook.text}</p>
   <button type="button" disabled={busy} onClick={()=>void outlookRequest('send')}>{tr('שליחת מייל ממותג','Send branded email')}</button>
   <button type="button" disabled={busy} onClick={()=>OUTLOOK(null)}>{tr('ביטול','Cancel')}</button>
 </section>}
 <button type="button" disabled={!draft||!approved} onClick={async()=>{
   if(!draft||!approved||!email)return;
   try{
     const allowed=await db!.rpc('outlook_referral_opinion_allowed',{presentation:email.presentation,opinion});
     if(allowed.error||allowed.data!==true){M(tr('יש לבדוק את הפרטים שאושרו לשיתוף.','Review the details approved for sharing.'));return}
     const {data}=await db!.auth.getSession();
     if(!data.session)throw Error('NOT_AUTHENTICATED');
     const issued=await fetch('/api/referral/guest',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token},
       body:JSON.stringify({action:'issue',presentation:email.presentation,lang})});
     if(!issued.ok){M(tr('לא ניתן להפיק קישור צפייה. בדקו שנציג הלקוח הפעיל משויך להפניה.','Could not create a viewing link. Check that the active client representative is linked to the referral.'));return}
     const {link}=await issued.json();
     const sharedDraft=agencyReferralDraft(email.context,{lang,presentation:email.presentation,screeningDate,opinion,guestLink:link});
     if(typeof ClipboardItem==='function')await navigator.clipboard.write([new ClipboardItem({
       'text/html':new Blob([sharedDraft.html],{type:'text/html'}),
       'text/plain':new Blob([sharedDraft.text],{type:'text/plain'}),
     })]);
     else await navigator.clipboard.writeText(sharedDraft.text);
     M(tr('גוף המייל הועתק','Email body copied'));
   }catch{M(tr('ההעתקה לא הצליחה. אפשר להעתיק את הטקסט ידנית.','Copy failed. You can copy the displayed text manually.'))}
 }}>{tr('העתקת גוף המייל','Copy email body')}</button>
 </section>}{message&&<p role="status">{message}</p>}</section>}
