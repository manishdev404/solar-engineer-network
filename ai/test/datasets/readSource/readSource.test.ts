import { readFileSync } from "node:fs";
import ExcelJS from "exceljs";
import { beforeEach, expect, it, vi } from "vitest";
import { applyRecipe } from "../../../src/datasets/applyRecipe/applyRecipe";
import { readSource } from "../../../src/datasets/readSource/readSource";
import { readScan } from "../../../src/tools/readScan/readScan";
import { fakeFetcher, fixture, recipe, source } from "../../helpers/helpers";

vi.mock("../../../src/tools/readScan/readScan", () => ({ readScan: vi.fn() }));
const file = (name: string) => readFileSync(new URL(`../../fixtures/${name}`, import.meta.url));
const url = "https://list.example/download?id=7";
const opens = (body: Buffer) => ({ ...fakeFetcher({}), fetchPage: vi.fn(async () => ({ ok: true as const, url, body, contentType: "" })) });
const read = async (kind: "html" | "csv" | "pdf", body: Buffer) => {
  const result = await readSource(opens(body), { kind }, url);
  if (!result.ok) throw new Error(result.reason);
  return result.page;
};
beforeEach(() => { vi.resetAllMocks(); });

it("reads the tables of a Word file like a web page, whatever kind was chosen", async () => {
  for (const kind of ["html", "csv", "pdf"] as const) {
    const page = await read(kind, file("vendors.docx"));
    expect(page.kind).toBe("html");
    expect(page.text).toContain("Example Kiran Power");
  }
  const page = await read("html", file("vendors.docx"));
  const plan = recipe({ rowSelector: "table tr", columns: { ...recipe().columns, name: "td:nth-child(2)", phone: "td:nth-child(4)", address: null } });
  const result = await applyRecipe(source({ url }), plan, { fetcher: fakeFetcher({}), runId: "r", log: vi.fn(async () => {}) }, [page]);
  if (result.status !== "ok") throw new Error(result.status);
  expect(result.records.map((record) => record.phone)).toEqual(["9000000001", "9000000002", "9000000003"]);
});

it("knows an Excel file, a CSV and a web page by what is in them", async () => {
  const book = new ExcelJS.Workbook();
  book.addWorksheet("One").addRow(["Surya", "9000000001"]);
  expect(await read("html", Buffer.from(await book.xlsx.writeBuffer()))).toMatchObject({ kind: "csv", rows: [["Surya", "9000000001"]] });
  expect(await read("csv", Buffer.from("name,phone\nSurya,9000000001"))).toMatchObject({ kind: "csv" });
  expect((await read("csv", Buffer.from(fixture("vendors.html")))).kind).toBe("html");
});

it("reads the scanned pages from their picture, and names the pages it could not read", async () => {
  vi.mocked(readScan).mockResolvedValue(new Map([[1, "1 | Example Surya Solar | 9000000001"]]));
  expect(await read("html", file("scan.pdf"))).toMatchObject({ kind: "pdf", text: "1 | Example Surya Solar | 9000000001", scannedPages: [1], unreadablePages: [] });
  expect(vi.mocked(readScan).mock.calls[0]?.[1]).toEqual([1]);
});

it("says why a scan or a broken file cannot be read", async () => {
  const reason = async (body: Buffer) => { const result = await readSource(opens(body), { kind: "pdf" }, url); return result.ok ? "" : result.reason; };
  vi.mocked(readScan).mockRejectedValue(new Error("the reader stopped"));
  expect(await reason(file("scan.pdf"))).toContain("the reader stopped");
  expect(await reason(Buffer.from("%PDF-1.4 broken"))).toBe("not a readable PDF");
  expect(await reason(Buffer.from("PK word/document.xml broken"))).toBe("not a readable Word file");
});
