import { env } from "./env";

// Signed download links work for 5 minutes (Handover §6: "restricted signed downloads").
export const DOWNLOAD_LINK_SECONDS = 5 * 60;

// env.ts requires the R2 settings everywhere except tests, which replace these calls with spies.
const bucket =
  env.R2_ENDPOINT && env.R2_BUCKET && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY
    ? new Bun.S3Client({
        endpoint: env.R2_ENDPOINT,
        bucket: env.R2_BUCKET,
        accessKeyId: env.R2_ACCESS_KEY_ID,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      })
    : null;

function requireBucket() {
  if (!bucket) throw new Error("R2 storage is not configured");
  return bucket;
}

// An object rather than bare functions so tests can spyOn(storage, "put").
export const storage = {
  async put(key: string, bytes: Uint8Array, type: string) {
    await requireBucket().write(key, bytes, { type });
  },
  // R2 serves the file with this type and Content-Disposition, so the browser shows a PDF
  // inline or saves it under its real name. Signing happens locally; no request is made.
  signedUrl(key: string, options: { type: string; disposition: string }) {
    return requireBucket().presign(key, {
      method: "GET",
      expiresIn: DOWNLOAD_LINK_SECONDS,
      type: options.type,
      contentDisposition: options.disposition,
    });
  },
};
