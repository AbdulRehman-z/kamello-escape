import { and, eq, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { parseId } from "../clients/queries";
import { db } from "../db/client";
import { transportAttachments, transportBookings } from "../db/schema";
import { contentDisposition, readUpload, uploadedFile } from "../files";
import { notFound } from "../http/errors";
import type { StaffEnv } from "../http/types";
import { DOWNLOAD_LINK_SECONDS, storage } from "../storage";
import { lockTransfer, requireNotCancelled } from "./transfers";

export const attachmentBody = z.object({ file: uploadedFile });

// Always staff only: these are receipts and notes about what a trip cost.
export async function addAttachment(
  transferId: string,
  file: File,
  actorId: string,
  requestId: string,
) {
  const { bytes, ...stored } = await readUpload(file);
  // Checked before storing too, so a cancelled or unknown transfer never gets a file in R2.
  const [transfer] = await db
    .select()
    .from(transportBookings)
    .where(eq(transportBookings.id, transferId));
  if (!transfer) throw notFound();
  requireNotCancelled(transfer);

  const id = crypto.randomUUID();
  const objectKey = `transport/${transferId}/${id}`;
  await storage.put(objectKey, bytes, stored.mimeType);
  // ponytail: a failed insert leaves an unreachable file in R2, as in bookings/documents.ts. Add
  // a cleanup job if that ever shows up.
  await db.transaction(async (tx) => {
    requireNotCancelled(await lockTransfer(tx, transferId));
    await tx
      .insert(transportAttachments)
      .values({ id, transportBookingId: transferId, ...stored, objectKey, uploadedBy: actorId });
    await writeAudit(tx, {
      actorUserId: actorId,
      action: "transport_attachment.added",
      entityType: "transport_attachment",
      entityId: id,
      metadata: { transportBookingId: transferId },
      requestId,
    });
  });
}

const current = (id: string) =>
  and(eq(transportAttachments.id, id), isNull(transportAttachments.archivedAt));

// Archived files answer 404: to staff they no longer exist.
async function findAttachment(id: string) {
  const [row] = await db.select().from(transportAttachments).where(current(id));
  if (!row) throw notFound();
  return row;
}

export const transportAttachmentRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .get("/:id/download", async (c) => {
    const id = parseId(c.req.param("id"));
    const attachment = await findAttachment(id);
    const url = storage.signedUrl(attachment.objectKey, {
      type: attachment.mimeType,
      disposition: contentDisposition("attachment", attachment.fileName),
    });
    await writeAudit(db, {
      actorUserId: c.get("user").id,
      action: "transport_attachment.link_created",
      entityType: "transport_attachment",
      entityId: id,
      metadata: { transportBookingId: attachment.transportBookingId },
      requestId: c.get("requestId"),
    });
    const expiresAt = new Date(Date.now() + DOWNLOAD_LINK_SECONDS * 1000).toISOString();
    return c.json({ data: { url, expiresAt } });
  })
  .delete("/:id", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    const { transportBookingId } = await findAttachment(id);
    await db.transaction(async (tx) => {
      requireNotCancelled(await lockTransfer(tx, transportBookingId));
      const [archived] = await tx
        .update(transportAttachments)
        .set({
          archivedAt: new Date(),
          archivedBy: actor.id,
          version: sql`${transportAttachments.version} + 1`,
        })
        .where(current(id))
        .returning({ id: transportAttachments.id });
      if (!archived) throw notFound();
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "transport_attachment.archived",
        entityType: "transport_attachment",
        entityId: id,
        metadata: { transportBookingId },
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  });
