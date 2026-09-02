import type { ReactNode } from 'react';

interface TextInputProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  action?: ReactNode;
}

export function TextInput({
  id,
  label,
  value,
  onChange,
  placeholder,
  className = '',
  action,
}: TextInputProps) {
  return (
    <div className={`input-group ${className}`.trim()}>
      <div className="input-label-row">
        <label className="input-label" htmlFor={id}>{label}</label>
        {action}
      </div>
      <span className="input-control">
        <input
          id={id}
          type="text"
          value={value}
          placeholder={placeholder}
          onChange={(event) => onChange(event.currentTarget.value)}
        />
      </span>
    </div>
  );
}


