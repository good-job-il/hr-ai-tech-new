'use client';

import {useId, useMemo, useState} from 'react';
import {roleOptions} from '../lib/career-taxonomy.mjs';

type RoleOption = {id: string; name: string; count: number};

export default function RoleInput({
  jobs, lang, value, onChange, onSelect, field = '', placeholder, dictionaryOnly = false,
}: {
  placeholder?: string;
  jobs: {title: string}[];
  field?: string;
  lang: 'he' | 'en';
  value: string;
  onChange: (value: string) => void;
  onSelect?: (id: string, label: string) => void;
  dictionaryOnly?: boolean;
}) {
  const he = lang === 'he';
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const options = useMemo(() => {
    const matches = roleOptions(jobs, field, value, lang);
    return dictionaryOnly ? matches.slice(0, 8) : matches;
  }, [dictionaryOnly, field, jobs, lang, value]);

  function close() {
    setOpen(false);
    setActive(-1);
  }

  function choose(option: RoleOption) {
    if (onSelect) onSelect(option.id, option.name);
    else onChange(option.name);
    close();
  }

  return <div className="fieldPicker" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) close();
  }}>
    <input role="combobox"
      aria-label={dictionaryOnly ? (he ? 'מקצוע או תפקיד' : 'Job title or profession') : (he ? 'תפקיד או מילת מפתח' : 'Role or keyword')}
      aria-expanded={open} aria-controls={id} aria-autocomplete="list"
      aria-activedescendant={open && active >= 0 ? id + '-' + active : undefined}
      autoComplete="off" maxLength={dictionaryOnly ? 100 : undefined}
      placeholder={placeholder ?? (he ? 'בחר תפקיד או הקלד מילת מפתח' : 'Select a role or type a keyword')}
      value={value} onFocus={() => setOpen(true)}
      onChange={event => { onChange(event.target.value); setOpen(true); setActive(-1); }}
      onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          setOpen(true);
          const down = event.key === 'ArrowDown';
          if (options.length) setActive(current => current < 0 ? (down ? 0 : options.length - 1) :
            (current + (down ? 1 : -1) + options.length) % options.length);
        } else if (event.key === 'Enter' && open) {
          if (active >= 0 && options[active]) {
            event.preventDefault();
            choose(options[active]);
          } else {
            if (!dictionaryOnly) event.preventDefault();
            close();
          }
        } else if (event.key === 'Escape' && open) {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}/>
    {open && <ul id={id} role="listbox" onClick={event => event.preventDefault()}
      aria-label={dictionaryOnly ? (he ? 'הצעות לתפקיד' : 'Role suggestions') : (he ? 'מילון תפקידים לפי תחום' : 'Role dictionary by field')}>
      {options.map((option, index) => <li id={id + '-' + index} key={option.id} role="option" aria-selected={active === index}
        onMouseMove={() => setActive(index)} onPointerDown={event => { event.preventDefault(); choose(option); }}>
        <bdi dir="auto">{option.name}</bdi>{!dictionaryOnly && <span>{option.count}</span>}
      </li>)}
      {(!dictionaryOnly || options.length === 0) && <li role="presentation" className="roleSearchHint">
        {dictionaryOnly ? (he ? 'לא נמצאו תפקידים תואמים. נסו ניסוח אחר.' : 'No matching roles. Try a different job title.') :
          (he ? (options.length ? 'אפשר גם להקליד מילת מפתח חופשית' : 'אין תפקיד תואם ברשימה · החיפוש ימשיך כמילת מפתח') :
            (options.length ? 'You can also search any keyword' : 'No matching role listed · searching as a keyword'))}
      </li>}
    </ul>}
  </div>;
}
