import type { ReactNode } from 'react';

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
}

interface SelectInputProps<T extends string = string> {
  id: string;
  label?: string;
  labelAction?: ReactNode;
  value: T;
  options: Array<SelectOption<T>>;
  onChange: (value: T) => void;
  className?: string;
  hint?: string;
  prefix?: ReactNode;
}

export function SelectInput<T extends string = string>({
  id,
  label,
  labelAction,
  value,
  options,
  onChange,
  className = '',
  hint,
  prefix,
}: SelectInputProps<T>) {
  return (
    <div className={`input-group ${className}`.trim()}>
      {label ? labelAction ? (
        <div className="input-label-row"><label className="input-label" htmlFor={id}>
          {label}
        </label>{labelAction}</div>
      ) : <label className="input-label" htmlFor={id}>{label}</label> : null}
      <div className="input-control select-control">
        {prefix ? <span className="input-affix input-prefix">{prefix}</span> : null}
        <select
          id={id}
          className="custom-select"
          value={value}
          onChange={(event) => onChange(event.currentTarget.value as T)}
          aria-describedby={hint ? `${id}-hint` : undefined}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <span className="select-chevron" aria-hidden="true">
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </span>
      </div>
      {hint ? <span className="input-hint" id={`${id}-hint`}>{hint}</span> : null}
    </div>
  );
}
