import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { parseId } from "../clients/queries";
import { db, type Tx } from "../db/client";
import { documentCategory, documents, users } from "../db/schema";
import { contentDisposition, readUpload, uploadedFile } from "../files";
import { notFound, versionConflict } from "../http/errors";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { DOWNLOAD_LINK_SECONDS, storage } from "../storage";
import { bookingArchived, findBooking, requireEditableBooking } from "./queries";

type DocumentRow = typeof documents.$inferSelect;
type DocumentWithUploader = { document: DocumentRow; uploadedByName: string };

const withUploader = { document: documents, uploadedByName: users.name };

// The object key and checksum stay on the server.
const toDocumentDto = ({ document, uploadedByName }: DocumentWithUploader) => ({
  id: document.id,
  bookingId: document.bookingId,
  fileName: document.fileName,
  category: document.category,
  mimeType: document.mimeType,
  sizeBytes: document.sizeBytes,
  visibleToClient: document.visibleToClient,
  uploadedBy: { id: document.uploadedBy, name: uploadedByName },
  createdAt: document.createdAt,
  updatedAt: document.updatedAt,
  version: document.version,
});

export const uploadDocumentBody = z.object({
  file: uploadedFile,
  category: z.enum(documentCategory.enumValues, { error: "Choose a category." }),
  // Multipart forms carry text, so the checkbox arrives as "true" or "false".
  visibleToClient: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
});
type UploadDocumentBody = z.infer<typeof uploadDocumentBody>;

const patchDocumentBody = z.object({
  version: z.number().int().positive(),
  category: z.enum(documentCategory.enumValues, { error: "Choose a category." }).optional(),
  visibleToClient: z.boolean().optional(),
});

const downloadQuery = z.object({
  disposition: z.enum(["inline", "attachment"]).default("attachment"),
});

// Archived documents answer 404: to staff they no longer exist.
async function findDocument(tx: Tx | typeof db, id: string) {
  const [row] = await tx
    .select(withUploader)
    .from(documents)
    .innerJoin(users, eq(users.id, documents.uploadedBy))
    .where(and(eq(documents.id, id), isNull(documents.archivedAt)));
  if (!row) throw notFound();
  return row;
}

export async function listDocuments(bookingId: string) {
  await findBooking(bookingId);
  const rows = await db
    .select(withUploader)
    .from(documents)
    .innerJoin(users, eq(users.id, documents.uploadedBy))
    .where(and(eq(documents.bookingId, bookingId), isNull(documents.archivedAt)))
    .orderBy(desc(documents.createdAt), desc(documents.id));
  return rows.map(toDocumentDto);
}

export async function uploadDocument(
  bookingId: string,
  body: UploadDocumentBody,
  actorId: string,
  requestId: string,
) {
  const { bytes, ...stored } = await readUpload(body.file);

  // Checked before storing too, so an archived or unknown booking never gets a file in R2.
  const { booking } = await findBooking(bookingId);
  if (booking.archivedAt) throw bookingArchived();

  const id = crypto.randomUUID();
  const objectKey = `bookings/${bookingId}/${id}`;
  await storage.put(objectKey, bytes, stored.mimeType);
  // ponytail: if the insert below fails, the file stays in R2 with no row pointing at it. Nobody
  // can reach it; it only costs storage. Add a cleanup job if failed inserts ever show up.
  await db.transaction(async (tx) => {
    await requireEditableBooking(tx, bookingId);
    await tx.insert(documents).values({
      id,
      bookingId,
      ...stored,
      category: body.category,
      objectKey,
      visibleToClient: body.visibleToClient,
      uploadedBy: actorId,
    });
    await writeAudit(tx, {
      actorUserId: actorId,
      action: "document.uploaded",
      entityType: "document",
      entityId: id,
      metadata: { bookingId, category: body.category, visibleToClient: body.visibleToClient },
      requestId,
    });
  });
  return toDocumentDto(await findDocument(db, id));
}

export const documentRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .patch("/:id", validate("json", patchDocumentBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, ...changes } = c.req.valid("json");
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const { document } = await findDocument(tx, id);
      await requireEditableBooking(tx, document.bookingId);
      if (document.version !== version) throw versionConflict();
      const [updated] = await tx
        .update(documents)
        .set({ ...changes, version: version + 1 })
        .where(and(eq(documents.id, id), eq(documents.version, version)))
        .returning({ id: documents.id });
      if (!updated) throw versionConflict();
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "document.updated",
        entityType: "document",
        entityId: id,
        metadata: { bookingId: document.bookingId, ...changes },
        requestId: c.get("requestId"),
      });
    });
    return c.json({ data: toDocumentDto(await findDocument(db, id)) });
  })
  .delete("/:id", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const { document } = await findDocument(tx, id);
      await requireEditableBooking(tx, document.bookingId);
      // Archived, not deleted: the row and the stored file stay as part of the booking's history.
      await tx
        .update(documents)
        .set({
          archivedAt: new Date(),
          archivedBy: actor.id,
          version: sql`${documents.version} + 1`,
        })
        .where(eq(documents.id, id));
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "document.archived",
        entityType: "document",
        entityId: id,
        metadata: { bookingId: document.bookingId },
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  })
  // Still works on an archived booking: archived records stay readable.
  .get("/:id/download", validate("query", downloadQuery), async (c) => {
    const id = parseId(c.req.param("id"));
    const { disposition } = c.req.valid("query");
    const { document } = await findDocument(db, id);
    const url = storage.signedUrl(document.objectKey, {
      type: document.mimeType,
      disposition: contentDisposition(disposition, document.fileName),
    });
    await writeAudit(db, {
      actorUserId: c.get("user").id,
      action: "document.link_created",
      entityType: "document",
      entityId: id,
      metadata: { bookingId: document.bookingId, disposition },
      requestId: c.get("requestId"),
    });
    const expiresAt = new Date(Date.now() + DOWNLOAD_LINK_SECONDS * 1000).toISOString();
    return c.json({ data: { url, expiresAt } });
  });
