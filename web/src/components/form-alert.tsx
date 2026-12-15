import { CircleAlertIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";

type FormAlertProps = {
  error: unknown;
  // Edit forms pass this so a lost race offers the other person's changes. `subject` names the
  // record, like "booking", and `onReload` fetches its latest version.
  conflict?: { subject: string; onReload: () => void };
};

// Forms put this alert at the top. On a phone the Save button can be a scroll away from it, and a
// message nobody sees makes Save look broken. Each failed save mounts a new alert, so this runs
// once per failure.
const scrollToAlert = (alert: HTMLElement | null) => {
  alert?.scrollIntoView({ block: "nearest" });
};

// A form-level error. Field problems show under their fields instead, so this stays empty then.
export function FormAlert({ error, conflict }: FormAlertProps) {
  if (!error) return null;
  if (error instanceof ApiError && Object.keys(error.fieldErrors).length > 0) return null;
  if (conflict && error instanceof ApiError && error.code === "VERSION_CONFLICT") {
    // The button sits under the text, not in AlertAction's corner, so it never covers the title
    // in a narrow side panel or on a phone.
    return (
      <Alert ref={scrollToAlert} variant="destructive">
        <CircleAlertIcon />
        <AlertTitle>
          Someone else changed this {conflict.subject} while you were editing.
        </AlertTitle>
        <AlertDescription className="flex flex-col items-start">
          <p>Load their changes, then make yours again.</p>
          <Button variant="outline" size="sm" onClick={conflict.onReload}>
            Load their changes
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  const message = error instanceof Error ? error.message : "Something went wrong. Try again.";
  return (
    <Alert ref={scrollToAlert} variant="destructive">
      <CircleAlertIcon />
      <AlertTitle>{message}</AlertTitle>
    </Alert>
  );
}
