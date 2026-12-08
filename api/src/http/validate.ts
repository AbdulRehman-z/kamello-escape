import { zValidator } from "@hono/zod-validator";
import type { ValidationTargets } from "hono";
import type { z } from "zod";
import { AppError, type FieldErrors } from "./errors";

function toFieldErrors(issues: z.core.$ZodIssue[]) {
  const fieldErrors: FieldErrors = {};
  for (const issue of issues) {
    const key = issue.path.join(".") || "_form";
    fieldErrors[key] ??= [];
    fieldErrors[key].push(issue.message);
  }
  return fieldErrors;
}

// Validates one part of the request with a Zod schema. Handlers read the result with
// c.req.valid(target). zValidator also hands the schema's input type to the typed web
// client, so fields with defaults (page, limit) stay optional there.
export function validate<Target extends keyof ValidationTargets, Schema extends z.ZodType>(
  target: Target,
  schema: Schema,
) {
  return zValidator(target, schema, (result) => {
    if (!result.success) {
      const fieldErrors = toFieldErrors(result.error.issues);
      throw new AppError(422, "VALIDATION_FAILED", "Some fields need attention.", fieldErrors);
    }
  });
}
