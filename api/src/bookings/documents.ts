import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { parseId } from "../clients/queries";
import { db, type Tx } from "../db/client";
import { DOCUMENT_MAX_BYTES, documentCategory, documents, users } from "../db/schema";
import { AppError, notFound, versionConflict } from "../http/errors";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { DOWNLOAD_LINK_SECONDS, storage } from "../storage";
import { bookingArchived, findBooking, requireEditableBooking } from "./queries";

type DocumentRow = typeof documents.$inferSelect;
type MimeType = DocumentRow["mimeType"];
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

// The first bytes of each allowed type. A renamed file can't pass as a PDF.
const SIGNATURES: { type: MimeType; bytes: number[] }[] = [
  { type: "application/pdf", bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] }, // "%PDF-"
  { type: "image/png", bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { type: "image/jpeg", bytes: [0xff, 0xd8, 0xff] },
];

export function detectFileType(bytes: Uint8Array): MimeType | null {
  const match = SIGNATURES.find((s) => s.bytes.every((byte, i) => bytes[i] === byte));
  return match?.type ?? null;
}

// Drops path separators and control characters, so the name is safe in a download header.
export function cleanFileName(name: string) {
  return (
    name
      .replace(/[\\/\p{Cc}]/gu, "")
      .trim()
      .slice(0, 200) || "document"
  );
}

// RFC 6266: a plain ASCII name for old browsers, then the exact name in UTF-8.
function contentDisposition(kind: "inline" | "attachment", fileName: string) {
  const ascii = fileName.replace(/[^\x20-\x7e]|["\\]/g, "_");
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

// Reported under the file field, like the API's other 422 answers.
const fileProblem = (status: 413 | 422, message: string) =>
  new AppError(
    status,
    status === 413 ? "FILE_TOO_LARGE" : "VALIDATION_FAILED",
    "Some fields need attention.",
    { file: [message] },
  );

const fileTooLarge = () => fileProblem(413, "Choose a file of 10 MB or less.");

// Refuses an oversized request before Hono reads it into memory. The margin is for the form
// fields around the file.
export const uploadLimit = bodyLimit({
  maxSize: DOCUMENT_MAX_BYTES + 64 * 1024,
  onError: () => {
    throw fileTooLarge();
  },
});

export const uploadDocumentBody = z.object({
  file: z.instanceof(File, { error: "Choose a file to upload." }),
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
  const { file } = body;
  if (file.size > DOCUMENT_MAX_BYTES) throw fileTooLarge();
  if (file.size === 0) throw fileProblem(422, "This file is empty. Choose another one.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mimeType = detectFileType(bytes);
  if (!mimeType) throw fileProblem(422, "Upload a PDF, JPG or PNG file.");

  // Checked before storing too, so an archived or unknown booking never gets a file in R2.
  const { booking } = await findBooking(bookingId);
  if (booking.archivedAt) throw bookingArchived();

  const id = crypto.randomUUID();
  const objectKey = `bookings/${bookingId}/${id}`;
  await storage.put(objectKey, bytes, mimeType);
  // ponytail: if the insert below fails, the file stays in R2 with no row pointing at it. Nobody
  // can reach it; it only costs storage. Add a cleanup job if failed inserts ever show up.
  await db.transaction(async (tx) => {
    await requireEditableBooking(tx, bookingId);
    await tx.insert(documents).values({
      id,
      bookingId,
      fileName: cleanFileName(file.name),
      category: body.category,
      mimeType,
      sizeBytes: bytes.length,
      checksumSha256: new Bun.CryptoHasher("sha256").update(bytes).digest("hex"),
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
