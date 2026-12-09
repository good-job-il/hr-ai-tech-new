'use client';

import {useId, useRef, type ReactNode} from 'react';
import {roles} from '../lib/career-taxonomy.mjs';
import {regions} from '../lib/job-regions.mjs';
import {withoutNiqqud} from '../lib/hebrew-text.mjs';
import {resumeSectionLimits, type AnonymousResume} from '../lib/anonymous-resume';
import UiIcon from './ui-icon';
import './anonymous-resume.css';

type Language = 'he' | 'en';

export const sectionLabels = {
  profile: {he:'פרופיל מקצועי', en:'Professional profile'},
  experience: {he:'ניסיון תעסוקתי', en:'Work experience'},
  education: {he:'השכלה והכשרה', en:'Education and training'},
  skills: {he:'כלים וכישורים', en:'Tools and skills'},
  languages: {he:'שפות', en:'Languages'},
} as const;

export function ResumeContents({value, lang}: {value: AnonymousResume; lang: Language}) {
  const title = roles.find(role => role.id === value.metadata.role_code)?.[lang];
  const region = regions.find(item => item.key === value.metadata.region_code)?.[lang];
  return <div className="anonymousResumeContents">
    {title && <h3>{withoutNiqqud(title)}</h3>}
    {region && <p>{region}</p>}
    {(Object.keys(resumeSectionLimits) as (keyof typeof resumeSectionLimits)[]).map(section => {
      const text = value.document[section];
      return text && <section key={section}>
        <h4>{sectionLabels[section][lang]}</h4>
        <p dir="auto">{withoutNiqqud(text)}</p>
      </section>;
    })}
  </div>;
}

export function AnonymousResumeDialog({lang, label, className, children, onOpen, showIcon = true, headingTrigger = false, dialogTitle}: {
  lang: Language; label: string; className?: string; children: ReactNode; onOpen?: () => void; showIcon?: boolean;
  headingTrigger?: boolean; dialogTitle?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const he = lang === 'he';
  const trigger = <button type="button" className={className ?? 'outlineButton'} aria-haspopup="dialog" onClick={() => {
    dialog.current?.showModal();
    onOpen?.();
  }}>{label}{showIcon && <UiIcon name="arrow-forward" size={16}/>}</button>;
  return <>
    {headingTrigger ? <h3>{trigger}</h3> : trigger}
    <dialog ref={dialog} className="anonymousResumeDialog" aria-labelledby={title} dir={he ? 'rtl' : 'ltr'}>
      <div className="anonymousResumeDialogHeader"><h2 id={title}>{dialogTitle ?? (he ? 'קורות חיים אנונימיים' : 'Anonymous resume')}</h2>
        <button type="button" onClick={() => dialog.current?.close()}>
          {he ? 'סגירה' : 'Close'}
        </button>
      </div>
      {children}
    </dialog>
  </>;
}
