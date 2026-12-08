import { CircleAlertIcon } from "lucide-react";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { ApiError } from "@/lib/api";

// A form-level error. Field problems show under their fields instead, so this stays empty then.
export function FormAlert({ error }: { error: unknown }) {
  if (!error) return null;
  if (error instanceof ApiError && Object.keys(error.fieldErrors).length > 0) return null;
  const message = error instanceof Error ? error.message : "Something went wrong. Try again.";
  return (
    <Alert variant="destructive">
      <CircleAlertIcon />
      <AlertTitle>{message}</AlertTitle>
    </Alert>
  );
}
