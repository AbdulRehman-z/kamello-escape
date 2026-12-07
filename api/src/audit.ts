import type { db, Tx } from "./db/client";
import { auditEvents } from "./db/schema";

export type AuditInput = {
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
  requestId?: string;
  ipAddress?: string | null;
};

// Call inside the same transaction as the change it records.
export async function writeAudit(tx: Tx | typeof db, event: AuditInput) {
  await tx.insert(auditEvents).values(event);
}
