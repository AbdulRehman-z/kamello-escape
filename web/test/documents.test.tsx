import { afterEach, expect, spyOn, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { apiError, fakeApi, json, noContent, renderApp, signedInAs, staffUser } from "./app";
import { bookingRecord, documentRecord, listOf } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const booking = (overrides: Record<string, unknown> = {}) => ({
  "GET /api/v1/bookings/b1": () => json({ data: bookingRecord(overrides) }),
});
const internalInvoice = documentRecord({
  id: "d2",
  fileName: "Supplier invoice CL-77812.pdf",
  category: "supplier_record",
  sizeBytes: 2_516_582,
  visibleToClient: false,
});

test("the documents page lists each file with its category and who can see it", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [documentRecord(), internalInvoice] }),
  });
  renderApp("/admin/bookings/b1/documents");
  expect(await screen.findByText("Hotel voucher, Harbourline Suites.pdf")).toBeDefined();
  expect(screen.getByText("128 KB · uploaded Dec 8, 2026 by Simone Knowles")).toBeDefined();
  expect(screen.getByText("2.4 MB · uploaded Dec 8, 2026 by Simone Knowles")).toBeDefined();
  expect(screen.getByRole("cell", { name: "Supplier record" })).toBeDefined();
  expect(screen.getByText("Client can see")).toBeDefined();
  expect(screen.getByText("Staff only")).toBeDefined();
});

test("a booking without documents says what to upload", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [] }),
  });
  renderApp("/admin/bookings/b1/documents");
  expect(await screen.findByText("No documents yet")).toBeDefined();
});

test("a failed list says so and offers a retry", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/documents": () =>
      // A 400 because 5xx answers are retried with a delay, which the test would wait out.
      apiError(400, "BAD_REQUEST", "The request could not be read."),
  });
  renderApp("/admin/bookings/b1/documents");
  expect(await screen.findByText("Documents didn't load")).toBeDefined();
  expect(screen.getByRole("button", { name: "Try again" })).toBeDefined();
});

test("uploading sends the file, category and visibility, then refreshes the list", async () => {
  let uploaded = false;
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/documents": () =>
      json({ data: uploaded ? [documentRecord({ fileName: "voucher.pdf" })] : [] }),
    "POST /api/v1/bookings/b1/documents": () => {
      uploaded = true;
      return json({ data: documentRecord({ fileName: "voucher.pdf" }) }, 201);
    },
  });
  renderApp("/admin/bookings/b1/documents");
  const file = new File(["%PDF-1.7"], "voucher.pdf", { type: "application/pdf" });
  fireEvent.change(await screen.findByLabelText("File"), { target: { files: [file] } });
  fireEvent.click(screen.getByRole("radio", { name: "Voucher" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Client can see this" }));
  fireEvent.click(screen.getByRole("button", { name: "Upload" }));

  expect(await screen.findByText("voucher.pdf uploaded.")).toBeDefined();
  const post = api.requests.find((r) => r.method === "POST");
  expect(post?.form?.get("category")).toBe("voucher");
  expect(post?.form?.get("visibleToClient")).toBe("true");
  const sent = post?.form?.get("file");
  expect(sent instanceof File ? sent.name : null).toBe("voucher.pdf");
  expect(await screen.findByRole("cell", { name: /^voucher\.pdf/ })).toBeDefined();
});

test("the browser refuses a missing file, a missing category and a file over 10 MB", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [] }),
  });
  renderApp("/admin/bookings/b1/documents");
  fireEvent.click(await screen.findByRole("button", { name: "Upload" }));
  expect(await screen.findByText("Choose a file to upload.")).toBeDefined();
  expect(screen.getByText("Choose a category.")).toBeDefined();

  const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "big.pdf");
  fireEvent.change(screen.getByLabelText("File"), { target: { files: [big] } });
  fireEvent.click(screen.getByRole("button", { name: "Upload" }));
  expect(await screen.findByText("Choose a file of 10 MB or less.")).toBeDefined();
  expect(api.requests.some((r) => r.method === "POST")).toBe(false);
});

test("the API's reason for refusing a file shows under the file field", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [] }),
    "POST /api/v1/bookings/b1/documents": () =>
      apiError(422, "VALIDATION_FAILED", "Some fields need attention.", {
        file: ["Upload a PDF, JPG or PNG file."],
      }),
  });
  renderApp("/admin/bookings/b1/documents");
  const file = new File(["hello"], "notes.pdf");
  fireEvent.change(await screen.findByLabelText("File"), { target: { files: [file] } });
  fireEvent.click(screen.getByRole("radio", { name: "Other" }));
  fireEvent.click(screen.getByRole("button", { name: "Upload" }));
  expect(await screen.findByText("Upload a PDF, JPG or PNG file.")).toBeDefined();
});

test("ticking a document shares it with the client, sending its version", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [internalInvoice] }),
    "PATCH /api/v1/documents/d2": () =>
      json({ data: { ...internalInvoice, visibleToClient: true, version: 2 } }),
  });
  renderApp("/admin/bookings/b1/documents");
  fireEvent.click(
    await screen.findByRole("checkbox", {
      name: "Client can see Supplier invoice CL-77812.pdf",
    }),
  );
  await waitFor(() =>
    expect(api?.requests.find((r) => r.method === "PATCH")?.body).toEqual({
      version: 1,
      visibleToClient: true,
    }),
  );
});

test("download asks for a fresh attachment link and opens it", async () => {
  const assign = spyOn(window.location, "assign").mockImplementation(() => {});
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [documentRecord()] }),
    "GET /api/v1/documents/d1/download": () =>
      json({ data: { url: "https://r2.example/signed", expiresAt: "2026-12-08T15:05:00.000Z" } }),
  });
  renderApp("/admin/bookings/b1/documents");
  fireEvent.click(
    await screen.findByRole("button", {
      name: "Download Hotel voucher, Harbourline Suites.pdf",
    }),
  );
  await waitFor(() => expect(assign).toHaveBeenCalledWith("https://r2.example/signed"));
  const link = api.requests.find((r) => r.path === "/api/v1/documents/d1/download");
  expect(link?.query.get("disposition")).toBe("attachment");
  assign.mockRestore();
});

test("preview shows the PDF in a dialog from an inline link", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [documentRecord()] }),
    "GET /api/v1/documents/d1/download": () =>
      json({ data: { url: "https://r2.example/inline", expiresAt: "2026-12-08T15:05:00.000Z" } }),
  });
  renderApp("/admin/bookings/b1/documents");
  fireEvent.click(
    await screen.findByRole("button", { name: "Preview Hotel voucher, Harbourline Suites.pdf" }),
  );
  const dialog = await screen.findByRole("dialog");
  const frame = await within(dialog).findByTitle(
    "Preview of Hotel voucher, Harbourline Suites.pdf",
  );
  expect(frame.getAttribute("src")).toBe("https://r2.example/inline");
  const link = api.requests.find((r) => r.path === "/api/v1/documents/d1/download");
  expect(link?.query.get("disposition")).toBe("inline");
});

test("archiving asks first, then removes the document", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [documentRecord()] }),
    "DELETE /api/v1/documents/d1": () => noContent(),
  });
  renderApp("/admin/bookings/b1/documents");
  fireEvent.click(
    await screen.findByRole("button", { name: "Archive Hotel voucher, Harbourline Suites.pdf" }),
  );
  const confirm = await screen.findByRole("alertdialog");
  fireEvent.click(within(confirm).getByRole("button", { name: "Archive document" }));
  await waitFor(() => expect(api?.requests.some((r) => r.method === "DELETE")).toBe(true));
});

test("an archived booking's documents can be read but not changed", async () => {
  api = fakeApi({
    ...session,
    ...booking({ archivedAt: "2026-12-08T16:00:00.000Z" }),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [documentRecord()] }),
  });
  renderApp("/admin/bookings/b1/documents");
  expect(await screen.findByText("This booking is archived.")).toBeDefined();
  expect(screen.queryByText("Upload a document")).toBeNull();
  expect(screen.queryByRole("button", { name: /^Archive / })).toBeNull();
  expect(
    screen.getByRole("button", { name: "Preview Hotel voucher, Harbourline Suites.pdf" }),
  ).toBeDefined();
  // Visibility is locked too: a click sends nothing.
  fireEvent.click(screen.getByRole("checkbox", { name: /^Client can see / }));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(api.requests.some((r) => r.method === "PATCH")).toBe(false);
});

test("the booking page shows its documents and how many the client can see", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/components": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/passengers": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/adjustments": () => json({ data: [] }),
    "GET /api/v1/commissions": () => json(listOf([])),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [documentRecord(), internalInvoice] }),
  });
  renderApp("/admin/bookings/b1");
  const card = await screen.findByRole("region", { name: "Documents" });
  expect(await within(card).findByText("1 of 2 visible to the client")).toBeDefined();
  expect(within(card).getByText("Internal")).toBeDefined();
  expect(within(card).getByRole("link", { name: "Manage" }).getAttribute("href")).toBe(
    "/admin/bookings/b1/documents",
  );
});
