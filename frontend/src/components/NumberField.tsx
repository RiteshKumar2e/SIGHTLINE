import "../styles/fields.css";
import { fieldOk } from "../utils/format";

interface Props {
  id: string; label: string; value: string; onChange: (v: string) => void;
  help?: string; min?: number; max?: number; unit?: string; optional?: boolean;
}

/** Keeps the text as typed, so a blank field stays "no value" instead of becoming 0. */
export function NumberField({ id, label, help, value, onChange, min, max, unit, optional }: Props) {
  const bad = !fieldOk(value, min, max, optional);
  const range = max === undefined ? `from ${min ?? 0}` : `from ${min ?? 0} to ${max}`;
  return (
    <div>
      <label htmlFor={id} className="field__label">{label}{unit && `, ${unit}`}</label>
      <input id={id} type="number" inputMode="decimal" step="any" value={value} min={min} max={max} onChange={(e) => onChange(e.target.value)}
        aria-invalid={bad} aria-describedby={`${id}-help`} placeholder={optional ? "Not set" : undefined} />
      <p className="field__help" id={`${id}-help`}>
        {bad ? <span className="u-error">Enter a number {range}{optional && ", or leave blank"}</span> : help}
      </p>
    </div>
  );
}
