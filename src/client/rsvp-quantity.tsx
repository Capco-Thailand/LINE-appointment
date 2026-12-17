import type { ReactNode, Ref } from 'react';

export function quantityNumber(value: string) {
  const number = Number(value);
  return /^[0-9]+$/.test(value) && Number.isSafeInteger(number) ? number : null;
}

export function RsvpQuantity({ id, label, stepLabel, value, max, onChange, disabled, invalid, describedBy, inputRef }: {
  id: string;
  label: ReactNode;
  stepLabel: string;
  value: string;
  max: number;
  onChange: (value: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  inputRef?: Ref<HTMLInputElement>;
}) {
  const count = quantityNumber(value);
  const canDecrease = count !== null && count > 0;
  const canIncrease = count !== null && count < max;
  return (
    <div className="rsvp-quantity-field">
      <label htmlFor={id}>{label}</label>
      <div className="rsvp-stepper">
        <button className="rsvp-secondary" type="button" aria-label={'ลด' + stepLabel}
          disabled={disabled} aria-disabled={!canDecrease || undefined}
          onClick={() => { if (canDecrease) onChange(String(Math.min(count - 1, max))); }}>−</button>
        <input className="rsvp-count" type="number" inputMode="numeric" min={0} max={max} step={1}
          id={id} ref={inputRef} value={value} disabled={disabled}
          aria-invalid={invalid || undefined} aria-describedby={describedBy}
          onChange={(event) => onChange(event.currentTarget.value)} />
        <button className="rsvp-secondary" type="button" aria-label={'เพิ่ม' + stepLabel}
          disabled={disabled} aria-disabled={!canIncrease || undefined}
          onClick={() => { if (canIncrease) onChange(String(count + 1)); }}>+</button>
      </div>
    </div>
  );
}
