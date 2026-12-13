import './payment-choices.css';

export function PaymentChoices<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (value: T) => void;
}) {
  return <fieldset className="payment-choices"><legend>{label}</legend><div>{options.map(option =>
    <button type="button" key={option.value} aria-pressed={value === option.value} onClick={() => onChange(option.value)}><span>{option.label}</span></button>
  )}</div></fieldset>;
}
