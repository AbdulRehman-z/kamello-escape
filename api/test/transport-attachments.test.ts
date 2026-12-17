import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";
import { db } from "../src/db/client";
import { auditEvents, transportAttachments } from "../src/db/schema";
import { storage } from "../src/storage";
import { dataOf, get, type Staff, send, signInStaff } from "./commission-fixtures";
import { api } from "./helpers";
import { acceptedTransfer } from "./transport-fixtures";

const putSpy = spyOn(storage, "put");
const signSpy = spyOn(storage, "signedUrl");
// Spies outlive their test file, so they are put back at the end (decision log, 8 Dec).
afterAll(() => {
  putSpy.mockRestore();
  signSpy.mockRestore();
});

let staff: Staff;
let transferId = "";
beforeEach(async () => {
  putSpy.mockReset().mockResolvedValue(undefined);
  signSpy.mockReset().mockReturnValue("https://r2.example/signed");
  staff = await signInStaff();
  transferId = (await acceptedTransfer(staff)).id;
});

const receipt = () =>
  new File([new TextEncoder().encode("%PDF-1.7\n% receipt\n")], "parking receipt.pdf", {
    type: "application/pdf",
  });

function upload(file: File) {
  const form = new FormData();
  form.set("file", file);
  return api(`/api/v1/transport/bookings/${transferId}/attachments`, {
    method: "POST",
    headers: { cookie: staff.cookie },
    body: form,
  });
}

test("a receipt is stored privately, listed on the transfer and audited", async () => {
  const saved = await dataOf(await upload(receipt()), 201);
  const [row] = await db.select().from(transportAttachments);
  expect(putSpy).toHaveBeenCalledWith(
    `transport/${transferId}/${row?.id}`,
    expect.anything(),
    "application/pdf",
  );
  expect(saved.attachments).toEqual([
    {
      id: row?.id,
      fileName: "parking receipt.pdf",
      mimeType: "application/pdf",
      sizeBytes: receipt().size,
      uploadedByName: "Test admin",
      createdAt: row?.createdAt.toISOString(),
    },
  ]);
  const actions = (await db.select().from(auditEvents)).map((event) => event.action);
  expect(actions).toContain("transport_attachment.added");
});

test("a file that isn't a PDF, JPG or PNG is refused without storing", async () => {
  const res = await upload(new File(["just text"], "receipt.pdf", { type: "application/pdf" }));
  expect(res.status).toBe(422);
  expect((await res.json()).error.fieldErrors.file).toEqual(["Upload a PDF, JPG or PNG file."]);
  expect(putSpy).not.toHaveBeenCalled();
});

test("downloads are short-lived links; an archived file answers 404 and its row stays", async () => {
  const saved = await dataOf(await upload(receipt()), 201);
  const attachment = `/api/v1/transport/attachments/${saved.attachments[0].id}`;
  const link = await dataOf(await get(staff, `${attachment}/download`));
  expect(link.url).toBe("https://r2.example/signed");
  expect(signSpy.mock.calls[0]?.[1].disposition).toStartWith("attachment;");

  expect((await send(staff, "DELETE", attachment)).status).toBe(204);
  expect((await get(staff, `${attachment}/download`)).status).toBe(404);
  expect((await send(staff, "DELETE", attachment)).status).toBe(404);
  expect(await db.select().from(transportAttachments)).toHaveLength(1);
});

test("a cancelled transfer takes no files", async () => {
  await send(staff, "POST", `/api/v1/transport/bookings/${transferId}/cancel`, {
    version: 1,
    reason: "Guest ill",
  });
  expect((await upload(receipt())).status).toBe(409);
  expect(putSpy).not.toHaveBeenCalled();
});
