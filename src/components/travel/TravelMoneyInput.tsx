import { useLayoutEffect, useRef, useState } from 'react';

interface TravelMoneyInputProps {
  id: string;
  label: string;
  labelClassName?: string;
  value: number;
  currency: string;
  hint: string;
  onChange: (value: number) => void;
}

const displayAmount = new Intl.NumberFormat('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Formatting is presentation only: focusing always restores the full stored precision. */
export function TravelMoneyInput({ id, label, labelClassName, value, currency, hint, onChange }: TravelMoneyInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const editing = draft !== null;
  const invalid = draft !== null && draft !== '' && (!Number.isFinite(Number(draft)) || Number(draft) < 0);
  const displayed = draft ?? displayAmount.format(value);
  useLayoutEffect(() => {
    // Select after the raw value renders, so formatting cannot move the caret
    // between focus and the first keystroke (including paste and autofill).
    if (editing) input.current?.select();
  }, [editing]);

  return (
    <div className="input-group travel-money-field">
      <label className={`input-label${labelClassName ? ` ${labelClassName}` : ''}`} htmlFor={id}>{label}</label>
      <span className="input-control">
        <span className="input-affix input-prefix">{currency}</span>
        <input ref={input} id={id} type="text" inputMode="decimal" autoComplete="off"
          value={displayed}
          style={{ fontSize: `clamp(12px, calc((100cqi - 64px) / ${Math.max(12, displayed.length)} * 1.65), 16px)` }}
          onFocus={() => setDraft(String(value))}
          onChange={event => {
            const next = event.currentTarget.value.replaceAll(',', '');
            setDraft(next);
            if (next.trim() !== '' && Number.isFinite(Number(next)) && Number(next) >= 0) onChange(Number(next));
          }}
          onBlur={() => setDraft(null)}
          onKeyDown={event => { if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur(); }}
          aria-invalid={invalid} aria-describedby={`${id}-hint`} />
      </span>
      <span className="input-hint" id={`${id}-hint`}>{invalid ? 'Enter a positive amount or zero.' : hint}</span>
    </div>
  );
}
