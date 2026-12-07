'use client';

import {useId, useMemo, useState} from 'react';
import {roleOptions} from '../lib/career-taxonomy.mjs';

type RoleOption = {id: string; name: string; count: number};

export default function RoleInput({
  jobs, lang, value, onChange, onSelect, field = '', placeholder,
}: {
  placeholder?: string;
  jobs: {title: string}[];
  field?: string;
  lang: 'he' | 'en';
  value: string;
  onChange: (value: string) => void;
  onSelect?: (id: string, label: string) => void;
}) {
  const he = lang === 'he';
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const options = useMemo(() => roleOptions(jobs, field, value, lang), [field, jobs, lang, value]);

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
      aria-label={he ? 'תפקיד או מילת מפתח' : 'Role or keyword'}
      aria-expanded={open} aria-controls={id} aria-autocomplete="list"
      aria-activedescendant={open && active >= 0 ? id + '-' + active : undefined}
      autoComplete="off"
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
          event.preventDefault();
          if (active >= 0 && options[active]) choose(options[active]);
          else close();
        } else if (event.key === 'Escape' && open) {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}/>
    {open && <ul id={id} role="listbox" onClick={event => event.preventDefault()}
      aria-label={he ? 'מילון תפקידים לפי תחום' : 'Role dictionary by field'}>
      {options.map((option, index) => <li id={id + '-' + index} key={option.id} role="option" aria-selected={active === index}
        onMouseMove={() => setActive(index)} onPointerDown={event => { event.preventDefault(); choose(option); }}>
        <bdi dir="auto">{option.name}</bdi><span>{option.count}</span>
      </li>)}
      <li role="presentation" className="roleSearchHint">
        {he ? (options.length ? 'אפשר גם להקליד מילת מפתח חופשית' : 'אין תפקיד תואם ברשימה · החיפוש ימשיך כמילת מפתח') :
          (options.length ? 'You can also search any keyword' : 'No matching role listed · searching as a keyword')}
      </li>
    </ul>}
  </div>;
}
