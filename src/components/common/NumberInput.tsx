import { useState } from 'react';
import type { ChangeEvent, FocusEvent, ReactNode } from 'react';

interface NumberInputProps {
  id: string;
  label: string;
  value: number;
  onChange: (value: number) => void;
  prefix?: ReactNode;
  suffix?: ReactNode;
  step?: number;
  min?: number;
  integer?: boolean;
  hint?: string;
  className?: string;
  action?: ReactNode;
}

export function NumberInput({
  id,
  label,
  value,
  onChange,
  prefix,
  suffix,
  step = 0.1,
  min = 0,
  integer = false,
  hint,
  className = '',
  action,
}: NumberInputProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(String(value));

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const nextDraft = event.currentTarget.value;
    const nextValue = event.currentTarget.valueAsNumber;
    setDraft(nextDraft);
    if (!Number.isFinite(nextValue) || nextValue < min) return;

    const normalized = integer ? Math.round(nextValue) : nextValue;
    if (integer && normalized !== nextValue) setDraft(String(normalized));
    onChange(normalized);
  };

  const handleFocus = (event: FocusEvent<HTMLInputElement>) => {
    setDraft(event.currentTarget.value);
    setIsEditing(true);
  };

  const handleBlur = () => {
    setIsEditing(false);
  };


  return (
    <div className={`input-group ${className}`.trim()}>
      <div className="input-label-row">
        <label className="input-label" htmlFor={id}>{label}</label>
        {action}
      </div>
      <span className="input-control">
        {prefix ? <span className="input-affix input-prefix">{prefix}</span> : null}
        <input
          id={id}
          type="number"
          inputMode={integer ? 'numeric' : 'decimal'}
          min={min}
          step={step}
          value={isEditing ? draft : value}
          onFocus={handleFocus}
          onChange={handleChange}
          onBlur={handleBlur}
          aria-invalid={isEditing && draft !== '' && (!Number.isFinite(Number(draft)) || Number(draft) < min)}
          aria-describedby={hint ? `${id}-hint` : undefined}
        />
        {suffix ? <span className="input-affix input-suffix">{suffix}</span> : null}
      </span>
      {hint ? <span className="input-hint" id={`${id}-hint`}>{hint}</span> : null}
    </div>
  );
}

