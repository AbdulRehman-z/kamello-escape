import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { SearchIcon } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import type { ClientDto } from "@/features/clients/queries";
import { clientOptionsQuery } from "./queries";

export type ClientOption = Pick<ClientDto, "id" | "name" | "email">;

type ClientPickerProps = {
  initial?: ClientOption;
  error?: string;
};

// A14: search active clients by name or email and choose one. The choice is a radio button
// named "clientId", so it submits with the rest of the form.
export function ClientPicker({ initial, error }: ClientPickerProps) {
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<ClientOption | undefined>(initial);
  // Shared with the radios below, which are rendered here rather than inside the Field.
  const errorId = useId();
  // Wait until typing pauses before searching.
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);
  const matches = useQuery(clientOptionsQuery(q));
  // The chosen client stays on top while staff search for something else.
  const options = [
    ...(picked ? [picked] : []),
    ...(matches.data ?? []).filter((option) => option.id !== picked?.id),
  ];

  return (
    <Field data-invalid={Boolean(error)} className="md:col-span-2" errorId={errorId}>
      <FieldLabel htmlFor="client-search">Client</FieldLabel>
      <InputGroup className="max-w-md">
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput
          id="client-search"
          type="search"
          placeholder="Search name or email"
          maxLength={200}
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-invalid={Boolean(error)}
        />
      </InputGroup>
      <fieldset aria-label="Matching clients" className="flex flex-col gap-2">
        {options.map((option) => (
          <label
            key={option.id}
            className="flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 has-checked:border-primary has-checked:bg-accent has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50"
          >
            <input
              type="radio"
              name="clientId"
              value={option.id}
              checked={picked?.id === option.id}
              onChange={() => setPicked(option)}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? errorId : undefined}
              className="size-4 accent-primary"
            />
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{option.name}</span>
              <span className="truncate text-xs text-muted-foreground">{option.email}</span>
            </span>
          </label>
        ))}
        {matches.isPending && !picked && (
          <div role="status" className="flex flex-col gap-2">
            <span className="sr-only">Loading clients</span>
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        )}
        {matches.isError && (
          <p className="flex items-center gap-3 text-destructive">
            Clients didn't load.
            <Button variant="outline" size="sm" onClick={() => matches.refetch()}>
              Try again
            </Button>
          </p>
        )}
        {matches.isSuccess && options.length === 0 && (
          <div className="text-muted-foreground">
            <p className="font-medium text-foreground">No active clients match</p>
            <p>
              Check the spelling, or{" "}
              <Link to="/admin/clients/new" className="underline underline-offset-4">
                add the client first
              </Link>
              .
            </p>
          </div>
        )}
      </fieldset>
      <FieldError>{error}</FieldError>
    </Field>
  );
}
