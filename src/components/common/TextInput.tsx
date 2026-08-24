interface TextInputProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

export function TextInput({ id, label, value, onChange, placeholder }: TextInputProps) {
  return (
    <label className="input-group" htmlFor={id}>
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
