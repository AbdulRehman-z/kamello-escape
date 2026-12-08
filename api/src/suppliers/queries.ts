import { eq } from "drizzle-orm";
import { db, type Tx } from "../db/client";
import { suppliers } from "../db/schema";
import { AppError, notFound } from "../http/errors";

export async function findSupplier(id: string, tx: Tx | typeof db = db) {
  const [row] = await tx.select().from(suppliers).where(eq(suppliers.id, id));
  if (!row) throw notFound();
  return row;
}

const supplierFieldError = (message: string) =>
  new AppError(422, "VALIDATION_FAILED", "Some fields need attention.", { supplierId: [message] });

// A component may only point at a supplier staff can still book with. The supplier comes from
// a form field, so a missing or archived one is a field problem (422), not a missing page (404).
export async function requireActiveSupplier(tx: Tx, id: string) {
  const [row] = await tx
    .select({ status: suppliers.status })
    .from(suppliers)
    .where(eq(suppliers.id, id));
  if (!row) throw supplierFieldError("Choose a supplier.");
  if (row.status === "archived") {
    throw supplierFieldError("This supplier is archived. Choose an active supplier.");
  }
}
