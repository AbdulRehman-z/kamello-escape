import { CalendarIcon } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { useErrorDescription } from "@/components/ui/field";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatCalendarDate } from "@/lib/format";
import { cn } from "@/lib/utils";

// Calendar dates travel as "2027-03-14". The calendar works with local Date objects,
// so convert at midnight local time and read the parts back, and the day never shifts.
// A date-time string without a zone parses as local time.
const toLocalDate = (value: string) => new Date(`${value}T00:00:00`);

function toCalendarDate(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

type DatePickerProps = {
  id: string;
  // Set name to send the date with the form, as a hidden input.
  name?: string;
  // Pass value and onChange to control the date, or defaultValue to let the picker hold it.
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  min?: string;
  max?: string;
  placeholder?: string;
  className?: string;
  "aria-invalid"?: boolean;
};

// Label it with a <label htmlFor={id}>. An empty string means no date.
export function DatePicker({
  id,
  name,
  value,
  defaultValue = "",
  onChange,
  min,
  max,
  placeholder = "Pick a date",
  className,
  "aria-invalid": invalid,
}: DatePickerProps) {
  const [ownValue, setOwnValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const popupRef = useRef<HTMLDivElement>(null);
  // The button reads out the chosen date, then the field's error when there is one.
  const describedBy = useErrorDescription(invalid, `${id}-value`);
  const current = value ?? ownValue;
  const selected = current ? toLocalDate(current) : undefined;
  const minDate = min ? toLocalDate(min) : undefined;
  const maxDate = max ? toLocalDate(max) : undefined;
  // The year list stops at the end of the current year unless told otherwise; trips are booked ahead.
  const lastMonth = maxDate ?? new Date(new Date().getFullYear() + 10, 11);

  function change(next: string) {
    setOwnValue(next);
    onChange?.(next);
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            id={id}
            variant="outline"
            aria-invalid={invalid}
            aria-describedby={describedBy}
            className={cn(
              // Look like the text inputs beside it, not like a button.
              "w-full justify-between border-input bg-transparent px-3 font-normal hover:bg-transparent aria-expanded:bg-transparent dark:bg-input/30",
              !current && "text-muted-foreground",
              className,
            )}
          />
        }
      >
        <span id={`${id}-value`}>{current ? formatCalendarDate(current) : placeholder}</span>
        <CalendarIcon className="text-muted-foreground" />
      </PopoverTrigger>
      {name && <input type="hidden" name={name} value={current} />}
      <PopoverContent
        ref={popupRef}
        className="w-auto p-0"
        align="start"
        // Start on the day the calendar marks as focusable (the chosen day, else today), so
        // keyboard users can move with the arrow keys at once instead of tabbing past the menus.
        initialFocus={() =>
          popupRef.current?.querySelector<HTMLElement>('[role="gridcell"] button[tabindex="0"]') ??
          true
        }
      >
        <Calendar
          mode="single"
          captionLayout="dropdown"
          selected={selected}
          defaultMonth={selected ?? minDate}
          startMonth={minDate}
          endMonth={lastMonth}
          disabled={[
            ...(minDate ? [{ before: minDate }] : []),
            ...(maxDate ? [{ after: maxDate }] : []),
          ]}
          onSelect={(date) => change(date ? toCalendarDate(date) : "")}
        />
        {current && (
          <div className="border-t p-2">
            <Button variant="ghost" size="sm" className="w-full" onClick={() => change("")}>
              Clear date
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
