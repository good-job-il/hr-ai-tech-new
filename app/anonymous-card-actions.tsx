'use client';

import {useId,useRef,useState} from 'react';
import {authorizedEmployerSearch} from '../lib/authorized-employer-search';
import {PoolActionForm,type PoolActionJob,type PoolActionPerson} from './candidate-pool-actions';

type Panel = 'note' | 'review';
type ReviewChoices = {jobs:PoolActionJob[];people:PoolActionPerson[]};

export function AnonymousCardActions({lang,reference,title,saved,canReview}:{
  lang:'he'|'en';reference:string;title:string;saved:boolean|null;canReview:boolean;
}) {
  const he = lang === 'he';
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const reviewRequest = useRef(0);
  const [isOpen,setIsOpen] = useState(false);
  const [panel,setPanel] = useState<Panel>('note');
  const [choices,setChoices] = useState<ReviewChoices|null>(null);
  const [loading,setLoading] = useState(false);
  const [choicesFailed,setChoicesFailed] = useState(false);
  const [favorite,setFavorite] = useState(saved);
  const [savingFavorite,setSavingFavorite] = useState(false);
  const [message,setMessage] = useState('');
  const reviewLabel = he ? 'העברה לרכז המגייס' : 'Send to recruiter';
  const noteLabel = he ? 'הערה פנימית' : 'Internal note';
  const failure = he ? 'הפעולה לא הושלמה. נסו שוב או רעננו את החיפוש.' : 'The action failed. Retry or refresh the search.';

  async function open(nextPanel:Panel) {
    setMessage('');
    setPanel(nextPanel);
    setIsOpen(true);
    if (nextPanel === 'note') {
      setLoading(false);
      setChoicesFailed(false);
      dialog.current?.showModal();
      return;
    }
    setLoading(true);
    setChoicesFailed(false);
    setChoices(null);
    dialog.current?.showModal();
    const request = ++reviewRequest.current;
    try {
      const result = await authorizedEmployerSearch({action:'review-options',ref:reference});
      if (request === reviewRequest.current) setChoices(result);
    } catch {
      if (request === reviewRequest.current) setChoicesFailed(true);
    } finally {
      if (request === reviewRequest.current) setLoading(false);
    }
  }

  async function toggleFavorite() {
    if (favorite === null || savingFavorite) return;
    setSavingFavorite(true);
    setMessage('');
    try {
      await authorizedEmployerSearch({action:favorite?'remove':'save',ref:reference});
      setFavorite(!favorite);
      setMessage(favorite ? (he?'הוסר מהמועדפים':'Removed from favorites') : (he?'נשמר במועדפים':'Saved to favorites'));
    } catch {
      setMessage(failure);
    } finally {
      setSavingFavorite(false);
    }
  }

  return <>
    <button type="button" className="outlineButton" aria-haspopup="dialog" onClick={()=>void open('note')}>{noteLabel}</button>
    <button type="button" className="outlineButton" aria-pressed={favorite??undefined}
      disabled={favorite===null||savingFavorite} onClick={()=>void toggleFavorite()}>
      {favorite ? (he?'הסרה מהמועדפים':'Remove from favorites') : (he?'שמירה למועדפים':'Save to favorites')}
    </button>
    {canReview&&<button type="button" className="outlineButton" aria-haspopup="dialog" onClick={()=>void open('review')}>{reviewLabel}</button>}
    {message&&<p className="employerCardActionStatus" role="status">{message}</p>}
    <dialog ref={dialog} className="anonymousResumeDialog" aria-labelledby={titleId}
      dir={he?'rtl':'ltr'} onClose={()=>{++reviewRequest.current;setIsOpen(false);setChoices(null);setChoicesFailed(false);setLoading(false)}}>
      <div className="anonymousResumeDialogHeader"><h2 id={titleId}>{panel==='note'?noteLabel:reviewLabel}</h2>
        <button type="button" onClick={()=>dialog.current?.close()}>{he?'סגירה':'Close'}</button>
      </div>
      {panel==='review'&&loading&&<p role="status">{he?'טוענים משרות ורכזי גיוס…':'Loading jobs and recruiters…'}</p>}
      {panel==='review'&&choicesFailed&&<p role="alert">{failure}</p>}
      {panel==='review'&&choices&&!choices.people.length&&
        <p role="status">{he?'אין כרגע רכז מגייס נוסף שזמין לקבלת הבקשה.':'There is no other eligible recruiter to receive this request.'}</p>}
      {panel==='review'&&choices&&!choices.jobs.length&&
        <p role="status">{he?'אין בארגון משרה זמינה לשיוך הבקשה.':'No organization job is available for this request.'}</p>}
      {isOpen && (panel==='note'||(choices?.jobs.length&&choices.people.length)) ?
        <PoolActionForm key={panel} action={panel} candidate={{id:reference,full_name:title}} lang={lang}
          jobs={choices?.jobs??[]} people={choices?.people??[]} anonymous
          submitAction={async fields=>{
            await authorizedEmployerSearch({action:panel,ref:reference,note:fields.get('note'),job:fields.get('job'),reviewer:fields.get('reviewer')});
          }}
          onDone={status=>{dialog.current?.close();setMessage(status)}} onCancel={()=>dialog.current?.close()}/> : null}
    </dialog>
  </>;
}
