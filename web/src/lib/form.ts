import { type RefObject, useEffect } from "react";
import { type FieldErrors, validationError } from "./api";

// Reads a text input by name. Text inputs always submit strings; a missing one reads as "".
export function readText(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

// After a failed submit, move keyboard focus to the first field marked invalid.
export function useFocusFirstInvalid(formRef: RefObject<HTMLFormElement | null>, error: unknown) {
  useEffect(() => {
    if (!error) return;
    formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
  }, [error, formRef]);
}

// Throws a validation error, without a request, when a required value is blank.
// messages maps each required field name to what to tell the person.
export function requireValues(values: Record<string, string>, messages: Record<string, string>) {
  const fieldErrors: FieldErrors = {};
  for (const [name, message] of Object.entries(messages)) {
    if (!values[name]?.trim()) fieldErrors[name] = [message];
  }
  if (Object.keys(fieldErrors).length > 0) throw validationError(fieldErrors);
}
