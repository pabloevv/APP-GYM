import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, X } from 'lucide-react';

export type NutritionOption = readonly [value: string, label: string, description?: string];

interface Props {
  label: string;
  value: string;
  options: readonly NutritionOption[];
  onChange: (value: string) => void;
}

/** A keyboard-accessible picker: anchored on desktop, a roomy sheet on phones. */
export function NutritionSelect({ label, value, options, onChange }: Props) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const search = useRef({ value: '', time: 0 });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [position, setPosition] = useState<CSSProperties>({});
  const selected = options.find(option => option[0] === value);

  function show() {
    const rect = trigger.current!.getBoundingClientRect();
    const width = Math.min(Math.max(rect.width, 320), window.innerWidth - 32);
    const below = window.innerHeight - rect.bottom - 16;
    const above = rect.top - 16;
    const openBelow = below >= 320 || below >= above;
    setPosition({
      width,
      left: Math.max(16, Math.min(rect.left, window.innerWidth - width - 16)),
      ...(openBelow ? { top: rect.bottom + 8 } : { bottom: window.innerHeight - rect.top + 8 }),
      maxHeight: Math.max(120, Math.min(420, (openBelow ? below : above) - 8)),
    });
    setActive(Math.max(0, options.findIndex(option => option[0] === value)));
    search.current = { value: '', time: 0 };
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    const origin = trigger.current;
    document.body.style.overflow = 'hidden';
    list.current?.focus({ preventScroll: true });
    const close = () => setOpen(false);
    window.addEventListener('resize', close);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('resize', close);
      origin?.focus({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  function choose(index: number) {
    onChange(options[index][0]);
    setOpen(false);
  }

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    const last = options.length - 1;
    if (event.key === 'ArrowDown') { event.preventDefault(); setActive(index => Math.min(last, index + 1)); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(index => Math.max(0, index - 1)); }
    else if (event.key === 'Home') { event.preventDefault(); setActive(0); }
    else if (event.key === 'End') { event.preventDefault(); setActive(last); }
    else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(active); }
    else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = Date.now();
      const query = (now - search.current.time > 600 ? '' : search.current.value) + event.key.toLocaleLowerCase();
      search.current = { value: query, time: now };
      const normalize = (text: string) => text.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const found = options.findIndex(option => normalize(option[1]).startsWith(normalize(query)));
      if (found >= 0) setActive(found);
      event.preventDefault();
    }
  }

  return <div className="nut-field nut-select">
    <span id={`${id}-label`}>{label}</span>
    <button type="button" ref={trigger} className="nut-select-trigger" aria-labelledby={`${id}-label ${id}-value`}
      aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? `${id}-dialog` : undefined} aria-describedby={selected?.[2] ? `${id}-description` : undefined}
      onClick={show} onKeyDown={event => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); show(); } }}>
      <span><strong id={`${id}-value`}>{selected?.[1] ?? 'Elige una opción'}</strong>{selected?.[2] && <small id={`${id}-description`}>{selected[2]}</small>}</span>
      <ChevronDown size={18} aria-hidden="true" />
    </button>
    {open && createPortal(<div className="nut-select-overlay" onClick={() => setOpen(false)}>
      <div id={`${id}-dialog`} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} className="nut-select-popover" style={position}
        onClick={event => event.stopPropagation()} onKeyDown={event => {
          if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setOpen(false); }
          if (event.key === 'Tab') {
            event.preventDefault();
            if (document.activeElement === list.current) closeButton.current?.focus();
            else list.current?.focus();
          }
        }}>
        <div className="nut-select-heading"><h3 id={`${id}-title`}>{label}</h3><button type="button" ref={closeButton} onClick={() => setOpen(false)} aria-label="Cerrar opciones"><X size={20} /></button></div>
        <div role="listbox" ref={list} tabIndex={0} aria-labelledby={`${id}-title`} aria-activedescendant={`${id}-option-${active}`} className="nut-select-list" onKeyDown={navigate}>
          {options.map(([optionValue, title, description], index) => <div role="option" id={`${id}-option-${index}`} key={optionValue}
            aria-selected={value === optionValue} className={`nut-select-option ${active === index ? 'is-active' : ''}`}
            onMouseDown={event => event.preventDefault()} onClick={() => choose(index)}>
            <span><strong>{title}</strong>{description && <small>{description}</small>}</span>
            <span className="nut-select-tick" aria-hidden="true">{value === optionValue && <Check size={17} />}</span>
          </div>)}
        </div>
      </div>
    </div>, document.body)}
  </div>;
}
