interface TextInputProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}

export function TextInput({ id, label, value, onChange, placeholder, className = '' }: TextInputProps) {
  return (
    <label className={`input-group ${className}`.trim()} htmlFor={id}>
      <span className="input-label">{label}</span>
      <span className="input-control">
        <input
          id={id}
          type="text"
          value={value}
          placeholder={placeholder}
          onChange={(event) => onChange(event.currentTarget.value)}
        />
      </span>
    </label>
  );
}
