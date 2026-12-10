import { useId } from "react";
import { FieldError, FieldLegend, FieldSet } from "@/components/ui/field";

type RadioChoicesProps<Value extends string> = {
  legend: string;
  name: string;
  options: readonly { value: Value; label: string; disabled?: boolean }[];
  defaultValue?: Value;
  // Pass to control the choice from outside; null means nothing chosen yet. Needs onChange.
  value?: Value | null;
  onChange?: (value: Value) => void;
  error?: string;
  className?: string;
};

// A labelled group of native radio buttons styled as tiles.
export function RadioChoices<Value extends string>({
  legend,
  name,
  options,
  defaultValue,
  value,
  onChange,
  error,
  className,
}: RadioChoicesProps<Value>) {
  const controlled = value !== undefined;
  // The radios are rendered here, outside the FieldSet's own scope, so they need the id passed in.
  const errorId = useId();
  return (
    <FieldSet data-invalid={Boolean(error)} className={className} errorId={errorId}>
      {/* A legend sits outside the fieldset's flex flow: its margin spaces it, not the gap. */}
      <FieldLegend variant="label" className="mb-2">
        {legend}
      </FieldLegend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={option.value}
            className="flex h-10 cursor-pointer items-center gap-2 rounded-md border px-3 has-checked:border-primary has-checked:bg-accent has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50 has-disabled:cursor-not-allowed has-disabled:text-muted-foreground"
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              disabled={option.disabled}
              {...(controlled
                ? { checked: option.value === value }
                : { defaultChecked: option.value === defaultValue })}
              onChange={onChange ? () => onChange(option.value) : undefined}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? errorId : undefined}
              className="size-4 accent-primary"
            />
            {option.label}
          </label>
        ))}
      </div>
      <FieldError className="-mt-3">{error}</FieldError>
    </FieldSet>
  );
}
