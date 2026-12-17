import { type UseQueryOptions, useQuery } from "@tanstack/react-query";
import { SearchIcon } from "lucide-react";
import { type ReactNode, useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";

type PickerOption = { id: string };

type SearchPickerProps<Option extends PickerOption> = {
  // The form field the chosen id submits as.
  name: string;
  label: string;
  placeholder: string;
  // Shown before anything is typed, in place of a list.
  hint: string;
  // What to say when a search finds nothing, with a way forward.
  noMatches: ReactNode;
  loadErrorText: string;
  search: (q: string) => UseQueryOptions<Option[], Error, Option[], string[]>;
  renderOption: (option: Option) => { title: string; detail: string };
  initial?: Option;
  onPick?: (option: Option) => void;
  error?: string;
  className?: string;
};

// Search, then choose one. Nothing is listed until staff type, so the list never grows with the
// number of records. The choice is a radio button, so it submits with the rest of the form.
export function SearchPicker<Option extends PickerOption>({
  name,
  label,
  placeholder,
  hint,
  noMatches,
  loadErrorText,
  search,
  renderOption,
  initial,
  onPick,
  error,
  className,
}: SearchPickerProps<Option>) {
  const inputId = useId();
  // Shared with the radios below, which are rendered here rather than inside the Field.
  const errorId = useId();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Option | undefined>(initial);
  // Wait until typing pauses before searching.
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);
  const matches = useQuery({ ...search(q), enabled: q !== "" });
  // The chosen option stays on top while staff search for something else.
  const options = [
    ...(picked ? [picked] : []),
    ...(q ? (matches.data ?? []) : []).filter((option) => option.id !== picked?.id),
  ];

  return (
    <Field data-invalid={Boolean(error)} className={className} errorId={errorId}>
      <FieldLabel htmlFor={inputId}>{label}</FieldLabel>
      <InputGroup>
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput
          id={inputId}
          type="search"
          placeholder={placeholder}
          maxLength={200}
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-invalid={Boolean(error)}
        />
      </InputGroup>
      {!q && !picked && !error && <FieldDescription>{hint}</FieldDescription>}
      <fieldset
        aria-label={`Matching ${label.toLowerCase()}s`}
        className="flex flex-col gap-2 empty:hidden"
      >
        {options.map((option) => {
          const { title, detail } = renderOption(option);
          return (
            <label
              key={option.id}
              className="flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 has-checked:border-primary has-checked:bg-accent has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50"
            >
              <input
                type="radio"
                name={name}
                value={option.id}
                checked={picked?.id === option.id}
                onChange={() => {
                  setPicked(option);
                  onPick?.(option);
                }}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? errorId : undefined}
                className="size-4 accent-primary"
              />
              <span className="flex min-w-0 flex-col">
                <span className="truncate font-medium">{title}</span>
                <span className="truncate text-xs text-muted-foreground">{detail}</span>
              </span>
            </label>
          );
        })}
        {q && matches.isPending && (
          <div role="status" className="flex flex-col gap-2">
            <span className="sr-only">Searching</span>
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        )}
        {q && matches.isError && (
          <p className="flex items-center gap-3 text-destructive">
            {loadErrorText}
            <Button variant="outline" size="sm" onClick={() => matches.refetch()}>
              Try again
            </Button>
          </p>
        )}
        {q && matches.isSuccess && matches.data.length === 0 && (
          <div className="text-muted-foreground">{noMatches}</div>
        )}
      </fieldset>
      <FieldError>{error}</FieldError>
    </Field>
  );
}
