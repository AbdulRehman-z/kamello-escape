// Bun's Postgres driver puts the SQLSTATE in `errno`; `code` is a generic Bun error name.
const sqlState = (e: unknown) =>
  typeof e === "object" && e !== null && "errno" in e ? String(e.errno) : undefined;

// True when Postgres rejected a write because of a unique constraint (SQLSTATE 23505).
// Drizzle wraps driver errors, so the state sits on the error's cause.
export function isUniqueViolation(err: unknown) {
  const cause = typeof err === "object" && err !== null && "cause" in err ? err.cause : undefined;
  return sqlState(err) === "23505" || sqlState(cause) === "23505";
}
