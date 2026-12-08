import { InfoIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import type { ConflictChange } from "@/lib/conflict";

// How a saved value reads in the notice. Forms pass their own for money, dates and choices.
export function plainValue(value: unknown) {
  if (value === null || value === undefined || value === "") return "blank";
  if (typeof value === "boolean") return value ? "yes" : "no";
  return String(value);
}

type ConflictNoticeProps = {
  changes: ConflictChange[];
  // The newer version, to show what the other person saved.
  theirs: Record<string, unknown>;
  labels: Record<string, string>;
  format?: (field: string, value: unknown) => string;
};

// After "Load their changes": says what the other person changed and what the form kept.
export function ConflictNotice({
  changes,
  theirs,
  labels,
  format = (_, value) => plainValue(value),
}: ConflictNoticeProps) {
  const shown = changes.filter((change) => labels[change.field]);
  return (
    <Alert variant="warning" role="status">
      <InfoIcon />
      <AlertTitle>Their changes are loaded. What you typed is kept.</AlertTitle>
      <AlertDescription>
        {shown.length === 0 ? (
          <p>They changed something this form doesn't show. Save again to keep your edits.</p>
        ) : (
          <>
            <ul className="my-2 flex list-disc flex-col gap-1 pl-4">
              {shown.map(({ field, alsoYours }) => (
                <li key={field}>
                  <span className="font-medium">{labels[field]}</span> is now{" "}
                  <span className="font-medium break-words">{format(field, theirs[field])}</span>.
                  {alsoYours && " You changed it too, so the form keeps yours."}
                </li>
              ))}
            </ul>
            <p>Check the form, then save again.</p>
          </>
        )}
      </AlertDescription>
    </Alert>
  );
}
