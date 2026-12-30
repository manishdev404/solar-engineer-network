import { beforeEach, expect, it, vi } from "vitest";
import { callStructured, TruncatedError } from "../../../src/core/model/model";
import { applyRecipe } from "../../../src/datasets/applyRecipe/applyRecipe";
import { splitText } from "../../../src/datasets/splitText/splitText";
import type { SourcePage } from "../../../src/datasets/readSource/readSource";
import { readCsv } from "../../../src/tools/readCsv/readCsv";
import { readHtml } from "../../../src/tools/readHtml/readHtml";
import { readPdf } from "../../../src/tools/readPdf/readPdf";
import { business, fakeFetcher, fixture, recipe, source } from "../../helpers/helpers";

vi.mock("../../../src/core/model/model", () => ({ callStructured: vi.fn(), CostLimitError: class extends Error {}, TruncatedError: class extends Error {} }));
const model = vi.mocked(callStructured);
beforeEach(() => { model.mockReset(); });

const url = "https://list.example/list";
const context = (pages: Parameters<typeof fakeFetcher>[0]) => ({ fetcher: fakeFetcher(pages), runId: "r", log: vi.fn(async () => {}) });

it("reads a clean HTML table with code only", async () => {
  const result = await applyRecipe(source(), recipe(), context({ [url]: fixture("vendors.html") }));
  if (result.status !== "ok") throw new Error(result.status);
  expect(result.records).toHaveLength(3);
  expect(result.records[0]).toMatchObject({
    name: "M/s Example Surya Solar", address: "H.No 1-1, Main Road, Hanamkonda 506001", district: "Warangal",
    phone: "9000000001", gstin: null, state: "Telangana", sourceUrl: url,
  });
  expect(result.records[1]?.phone).toBeNull();
  expect(model).not.toHaveBeenCalled();
});

it("follows the next page once, and survives a missing one", async () => {
  const ctx = context({ [url]: fixture("vendors.html") });
  const result = await applyRecipe(source(), recipe({ pagination: { nextSelector: "a[rel=next]" } }), ctx);
  expect(result).toMatchObject({ status: "ok" });
  expect(ctx.log).toHaveBeenCalledWith("failed", expect.stringContaining("page 2"), expect.anything());
});

it("reports a changed layout instead of saving bad records", async () => {
  const pages = { [url]: fixture("vendors.html") };
  expect(await applyRecipe(source(), recipe({ requiredFields: ["gstin"] }), context(pages))).toEqual({ status: "layout_changed" });
  expect(await applyRecipe(source(), recipe({ rowSelector: "#gone tr" }), context(pages))).toEqual({ status: "layout_changed" });
});

it("reports a selector that is not valid CSS", async () =>
  expect(await applyRecipe(source(), recipe({ rowSelector: "tr[[" }), context({ [url]: fixture("vendors.html") }))).toMatchObject({ status: "failed" }));

it("reads PDF text with the AI, and drops what is not on the page", async () => {
  const text = fixture("vendors-pdf.txt");
  const line = text.split("\n")[1] ?? "";
  model.mockResolvedValue({ businesses: [
    business({ evidenceText: line, phone: "9000000001", gstin: "36ABCDE1234F1Z5" }),
    business({ name: "Invented Solar", evidenceText: "3 Invented Solar Warangal" }),
  ] });
  const page: SourcePage = { kind: "pdf", url, text, unreadablePages: [3], scannedPages: [] };
  const ctx = context({});
  const result = await applyRecipe(source({ kind: "pdf" }), recipe({ kind: "pdf", mode: "ai" }), ctx, [page]);
  if (result.status !== "ok") throw new Error(result.status);
  expect(result.records).toHaveLength(1);
  expect(result.records[0]).toMatchObject({ phone: "9000000001", gstin: null });
  expect(ctx.log).toHaveBeenCalledWith("skipped", expect.stringContaining("Dropped 1"), expect.anything());
  expect(ctx.log).toHaveBeenCalledWith("skipped", expect.stringContaining("3"), expect.anything());
});

it("splits long text without losing lines", () => {
  const lines = Array.from({ length: 1000 }, (_, i) => `line ${i} ${"x".repeat(30)}`);
  const chunks = splitText(lines.join("\n"));
  expect(chunks.length).toBeGreaterThan(1);
  expect(new Set(chunks.flatMap((chunk) => chunk.split("\n"))).size).toBe(1000);
});

it("reads CSV with quotes", () =>
  expect(readCsv('a,"b, ""c""\nd"\r\n\r\n1,2')).toEqual([["a", 'b, "c"\nd'], ["1", "2"]]));

/** The smallest valid PDF, with the given drawing commands on its one page. */
function pdf(content: string): Buffer {
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 600]/Contents 4 0 R/Resources<</Font<</F 5 0 R>>>>>>",
    `<</Length ${content.length}>>stream\n${content}\nendstream`, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ];
  let out = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj${object}endobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  return Buffer.from(`${out}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`);
}

it("reads a PDF page and reports one without text as unreadable", async () => {
  expect(await readPdf(pdf("BT /F 12 Tf 50 500 Td (Example Surya Solar, Warangal) Tj ET")))
    .toEqual([{ page: 1, text: "Example Surya Solar, Warangal", unreadable: false }]);
  expect(await readPdf(pdf("0 0 50 50 re f"))).toMatchObject([{ unreadable: true }]);
});

it("refuses a page built to freeze the parser", () => {
  expect(() => readHtml("<div>".repeat(500_000))).toThrow("nested too deeply");
  expect(readHtml("<div><span>a</span></div>".repeat(3000)).text).toContain("a");
});

it("splits the text when the answer is cut off, and loses nothing", async () => {
  const lines = Array.from({ length: 12 }, (_, i) => `Firm${i + 1}x Solar 90000000${i + 10}`);
  model.mockImplementation(async ({ prompt }) => {
    const found = lines.filter((line) => prompt.user.includes(line));
    if (found.length > 6) throw new TruncatedError("cut");
    return { businesses: found.map((line) => business({ name: line.split(" Solar")[0] ?? "", evidenceText: line })) };
  });
  const page: SourcePage = { kind: "pdf", url, text: lines.join("\n"), unreadablePages: [], scannedPages: [] };
  const result = await applyRecipe(source({ kind: "pdf" }), recipe({ kind: "pdf", mode: "ai" }), context({}), [page]);
  expect(result).toMatchObject({ status: "ok" });
  expect(result.status === "ok" && new Set(result.records.map((r) => r.name)).size).toBe(12);
});

it("does not give a business the phone number of its neighbour", async () => {
  model.mockResolvedValue({ businesses: [business({ evidenceText: "Example Surya Solar Main Road", phone: "9000000002" })] });
  const page: SourcePage = { kind: "pdf", url, text: "Example Surya Solar Main Road\nExample Kiran 9000000002", unreadablePages: [], scannedPages: [] };
  const result = await applyRecipe(source({ kind: "pdf" }), recipe({ kind: "pdf", mode: "ai" }), context({}), [page]);
  expect(result.status === "ok" && result.records[0]?.phone).toBeNull();
});

it("splits a list without a state by its addresses, and never saves the row of headings", async () => {
  const csv = `Sl No,Name of the company,Address,District,Mobile No,Work
1,Example Surya Solar,"Ameerpet, Hyderabad - 500 038",Hyderabad,9000000001,Rooftop
2,Example Haryana Power,"Sector 66, Gurgaon - 122102 Haryana",Gurgaon,9000000002,Pumps
3,Example Town Traders,Main Road,,9000000003,Pumps`;
  // This is what the AI once answered: no heading rows, and a state called "Unknown".
  const read = recipe({ kind: "csv", rowSelector: null, headerRows: 0, state: "Unknown" });
  const result = await applyRecipe(source({ kind: "csv", state: null }), read, context({ [url]: csv }));
  if (result.status !== "ok") throw new Error(result.status);
  expect(result.records.map(({ name, state, pincode }) => [name, state, pincode])).toEqual([
    ["Example Surya Solar", "Telangana", "500038"], ["Example Haryana Power", "Haryana", "122102"], ["Example Town Traders", null, null],
  ]);
  expect(result.records[0]?.metadata).toContain("Work: Rooftop");
});
