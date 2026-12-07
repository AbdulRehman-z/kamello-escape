import type { ValidationTargets } from "hono";
import { validator } from "hono/validator";
import type { z } from "zod";
import { AppError, type FieldErrors } from "./errors";

// Hono validator backed by a Zod schema. Route handlers read the result with c.req.valid(target).
export function validate<Target extends keyof ValidationTargets, Schema extends z.ZodType>(
  target: Target,
  schema: Schema,
) {
  return validator(target, (value): z.output<Schema> => {
    const result = schema.safeParse(value);
    if (result.success) return result.data;

    const fieldErrors: FieldErrors = {};
    for (const issue of result.error.issues) {
      const key = issue.path.join(".") || "_form";
      fieldErrors[key] ??= [];
      fieldErrors[key].push(issue.message);
    }
    throw new AppError(422, "VALIDATION_FAILED", "Some fields need attention.", fieldErrors);
  });
}
