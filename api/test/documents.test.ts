import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { eq } from "drizzle-orm";
import { cleanFileName, detectFileType } from "../src/bookings/documents";
import { db } from "../src/db/client";
import { auditEvents, documents } from "../src/db/schema";
import { storage } from "../src/storage";
import { api, json, makeUser, signIn } from "./helpers";

let staff = "";
let bookingId = "";

const putSpy = spyOn(storage, "put");
const signSpy = spyOn(storage, "signedUrl");

// Real file signatures followed by filler, so the API recognises each type.
const pdfBytes = () => new TextEncoder().encode("%PDF-1.7\n% test file\n");
const pngBytes = () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const pdfFile = (name = "Hotel voucher.pdf") =>
  new File([pdfBytes()], name, { type: "application/pdf" });

const get = (path: string, cookie = staff) => api(path, { headers: { cookie } });

function upload(
  file: File,
  fields: Record<string, string> = { category: "voucher" },
  cookie = staff,
) {
  const form = new FormData();
  form.set("file", file);
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return api(`/api/v1/bookings/${bookingId}/documents`, {
    method: "POST",
    headers: { cookie },
    body: form,
  });
}

async function makeBooking() {
  const client = await json(
    "POST",
    "/api/v1/clients",
    { name: "Marcus Pinder", email: "m.pinder@example.com", phone: "+1 242 555 0190" },
    staff,
  );
  const res = await json(
    "POST",
    "/api/v1/bookings",
    {
      clientId: (await client.json()).data.id,
      title: "Western Caribbean cruise",
      type: "cruise",
      destination: "Cozumel",
      startDate: "2027-03-14",
      endDate: "2027-03-21",
      passengerCount: 2,
      totalMinor: 684000,
      currency: "USD",
      status: "pending",
    },
    staff,
  );
  return (await res.json()).data.id as string;
}

beforeEach(async () => {
  putSpy.mockResolvedValue(undefined);
  signSpy.mockReturnValue("https://r2.example/signed");
  const admin = await makeUser("admin");
  staff = await signIn(admin.email, admin.password);
  bookingId = await makeBooking();
});
afterEach(() => {
  putSpy.mockReset();
  signSpy.mockReset();
});

test("a PDF upload is stored under a key without its name, checksummed, hidden and audited", async () => {
  const res = await upload(pdfFile());
  expect(res.status).toBe(201);
  const { data } = await res.json();
  expect(data).toMatchObject({
    bookingId,
    fileName: "Hotel voucher.pdf",
    category: "voucher",
    mimeType: "application/pdf",
    sizeBytes: pdfBytes().length,
    visibleToClient: false,
    version: 1,
  });
  expect(data.objectKey).toBeUndefined();
  expect(putSpy).toHaveBeenCalledWith(
    `bookings/${bookingId}/${data.id}`,
    pdfBytes(),
    "application/pdf",
  );

  const [row] = await db.select().from(documents).where(eq(documents.id, data.id));
  expect(row?.checksumSha256).toBe(new Bun.CryptoHasher("sha256").update(pdfBytes()).digest("hex"));
  const [event] = await db.select().from(auditEvents).where(eq(auditEvents.entityId, data.id));
  expect(event).toMatchObject({ action: "document.uploaded", entityType: "document" });
});

test("the file's own bytes decide its type, not its name or claimed type", async () => {
  const png = await upload(new File([pngBytes()], "scan.pdf", { type: "application/pdf" }));
  expect((await png.json()).data.mimeType).toBe("image/png");

  const text = new File(["just text"], "itinerary.pdf", { type: "application/pdf" });
  const res = await upload(text);
  expect(res.status).toBe(422);
  expect((await res.json()).error.fieldErrors.file).toEqual(["Upload a PDF, JPG or PNG file."]);
  expect(putSpy).toHaveBeenCalledTimes(1); // only the PNG
});

test("an empty file, a missing file and a missing category are refused without storing", async () => {
  const empty = await upload(new File([], "empty.pdf"));
  expect((await empty.json()).error.fieldErrors.file).toEqual([
    "This file is empty. Choose another one.",
  ]);
  const noCategory = await upload(pdfFile(), {});
  expect((await noCategory.json()).error.fieldErrors.category).toEqual(["Choose a category."]);
  const form = new FormData();
  form.set("category", "voucher");
  const noFile = await api(`/api/v1/bookings/${bookingId}/documents`, {
    method: "POST",
    headers: { cookie: staff },
    body: form,
  });
  expect((await noFile.json()).error.fieldErrors.file).toEqual(["Choose a file to upload."]);
  expect(putSpy).not.toHaveBeenCalled();
  expect(await db.$count(documents)).toBe(0);
});

test("a file over 10 MB is refused before it is read", async () => {
  const big = new Uint8Array(10 * 1024 * 1024 + 1);
  big.set(pdfBytes());
  const res = await upload(new File([big], "huge.pdf"));
  expect(res.status).toBe(413);
  expect((await res.json()).error.fieldErrors.file).toEqual(["Choose a file of 10 MB or less."]);
  expect(putSpy).not.toHaveBeenCalled();
});

test("an archived booking takes no new documents", async () => {
  await api(`/api/v1/bookings/${bookingId}/archive`, {
    method: "POST",
    headers: { cookie: staff },
  });
  const res = await upload(pdfFile());
  expect(res.status).toBe(409);
  expect((await res.json()).error.code).toBe("BOOKING_ARCHIVED");
  expect(putSpy).not.toHaveBeenCalled();
});

test("staff list, share and archive documents, with version checks", async () => {
  const first = (await (await upload(pdfFile("Itinerary.pdf"))).json()).data;
  const second = (await (await upload(pdfFile("Voucher.pdf"))).json()).data;
  const list = await (await get(`/api/v1/bookings/${bookingId}/documents`)).json();
  expect(list.data.map((d: { id: string }) => d.id)).toEqual([second.id, first.id]); // newest first

  const share = await json(
    "PATCH",
    `/api/v1/documents/${first.id}`,
    { version: 1, visibleToClient: true, category: "itinerary" },
    staff,
  );
  expect((await share.json()).data).toMatchObject({
    visibleToClient: true,
    category: "itinerary",
    version: 2,
  });
  const stale = await json("PATCH", `/api/v1/documents/${first.id}`, { version: 1 }, staff);
  expect(stale.status).toBe(409);

  const remove = await api(`/api/v1/documents/${first.id}`, {
    method: "DELETE",
    headers: { cookie: staff },
  });
  expect(remove.status).toBe(204);
  const after = await (await get(`/api/v1/bookings/${bookingId}/documents`)).json();
  expect(after.data.map((d: { id: string }) => d.id)).toEqual([second.id]);
  const [kept] = await db.select().from(documents).where(eq(documents.id, first.id));
  expect(kept?.archivedAt).not.toBeNull(); // still in the database
  expect((await get(`/api/v1/documents/${first.id}/download`)).status).toBe(404);
});

test("a download link is signed for 5 minutes with the file's name, and audited", async () => {
  const doc = (await (await upload(pdfFile("Cruise confirmation, Coral.pdf"))).json()).data;
  const res = await get(`/api/v1/documents/${doc.id}/download?disposition=inline`);
  expect(res.status).toBe(200);
  const { data } = await res.json();
  expect(data.url).toBe("https://r2.example/signed");
  const secondsLeft = (new Date(data.expiresAt).getTime() - Date.now()) / 1000;
  expect(secondsLeft).toBeGreaterThan(290);
  expect(secondsLeft).toBeLessThanOrEqual(300);
  expect(signSpy).toHaveBeenCalledWith(`bookings/${bookingId}/${doc.id}`, {
    type: "application/pdf",
    disposition:
      "inline; filename=\"Cruise confirmation, Coral.pdf\"; filename*=UTF-8''Cruise%20confirmation%2C%20Coral.pdf",
  });
  const [event] = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "document.link_created"));
  expect(event?.metadata).toMatchObject({ bookingId, disposition: "inline" });
});

test("clients can't reach booking documents", async () => {
  const doc = (await (await upload(pdfFile())).json()).data;
  const client = await makeUser("client");
  const cookie = await signIn(client.email, client.password);
  expect((await get(`/api/v1/bookings/${bookingId}/documents`, cookie)).status).toBe(403);
  expect((await upload(pdfFile(), { category: "voucher" }, cookie)).status).toBe(403);
  expect((await get(`/api/v1/documents/${doc.id}/download`, cookie)).status).toBe(403);
});

test("an unknown booking answers 404", async () => {
  bookingId = crypto.randomUUID();
  expect((await get(`/api/v1/bookings/${bookingId}/documents`)).status).toBe(404);
  expect((await upload(pdfFile())).status).toBe(404);
});

test("file names lose path parts and control characters", () => {
  expect(cleanFileName("../../etc/pass\u0000wd.pdf")).toBe("....etcpasswd.pdf");
  expect(cleanFileName("   ")).toBe("document");
  expect(cleanFileName(`${"a".repeat(300)}.pdf`)).toHaveLength(200);
});

test("only PDF, JPEG and PNG signatures are recognised", () => {
  expect(detectFileType(pdfBytes())).toBe("application/pdf");
  expect(detectFileType(pngBytes())).toBe("image/png");
  expect(detectFileType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
  expect(detectFileType(new TextEncoder().encode("GIF89a"))).toBeNull();
});
