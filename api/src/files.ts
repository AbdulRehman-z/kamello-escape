import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { DOCUMENT_MAX_BYTES, type documentMimeType } from "./db/schema";
import { AppError } from "./http/errors";

// Rules for every file staff upload: booking documents (A20) and transfer attachments (A35).

type MimeType = (typeof documentMimeType.enumValues)[number];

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
export function contentDisposition(kind: "inline" | "attachment", fileName: string) {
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

export const uploadedFile = z.instanceof(File, { error: "Choose a file to upload." });

// Reads and checks an uploaded file. The type comes from its bytes, never from the browser.
export async function readUpload(file: File) {
  if (file.size > DOCUMENT_MAX_BYTES) throw fileTooLarge();
  if (file.size === 0) throw fileProblem(422, "This file is empty. Choose another one.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mimeType = detectFileType(bytes);
  if (!mimeType) throw fileProblem(422, "Upload a PDF, JPG or PNG file.");
  return {
    bytes,
    mimeType,
    sizeBytes: bytes.length,
    fileName: cleanFileName(file.name),
    checksumSha256: new Bun.CryptoHasher("sha256").update(bytes).digest("hex"),
  };
}
