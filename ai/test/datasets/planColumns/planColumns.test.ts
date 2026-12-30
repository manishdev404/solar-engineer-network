import { COLLECT_ALL } from "@testabc/shared";
import { beforeEach, expect, it, vi } from "vitest";
import { callStructured } from "../../../src/core/model/model";
import { applyRecipe } from "../../../src/datasets/applyRecipe/applyRecipe";
import { planRecipe } from "../../../src/datasets/learnRecipe/learnRecipe";
import { fieldOf, planColumns } from "../../../src/datasets/planColumns/planColumns";
import type { SourcePage } from "../../../src/datasets/readSource/readSource";
import { business, fakeFetcher, recipe, source } from "../../helpers/helpers";

vi.mock("../../../src/core/model/model", () => ({ callStructured: vi.fn(), CostLimitError: class extends Error {}, TruncatedError: class extends Error {} }));
const model = vi.mocked(callStructured);
beforeEach(() => { model.mockReset(); });

const sheet = (rows: string[][], url = "https://list.example/a.csv"): SourcePage => ({ kind: "csv", url, rows, text: rows.map((row) => row.join(" ")).join("\n") });
const context = () => ({ fetcher: fakeFetcher({}), runId: "r", log: vi.fn(async () => {}) });
const HEAD = ["Sr No", "Name of the Firm", "Registered Address", "Mobile No.", "E-mail ID", "Capacity (kW)"];
const ONE = ["1", "Surya Kiran Solar", "Baner, Pune 411045", "9000000001", "a@surya.example", "50"];
const TWO = ["2", "Tejas Rooftop", "Kothrud, Pune 411038", "9000000002, 020-24567890", "-", "20"];

it("knows what a heading means, and when it is not sure", () => {
  const all = (field: string | null, ...headings: string[]) => { for (const heading of headings) expect(fieldOf(heading), heading).toBe(field); };
  all("name", "Name", "Company Name", "Name of the Empanelled Vendor", "M/s Firm", "Agency");
  all("phone", "Mobile No.", "Contact No", "Phone Number", "Contact Person Mobile No", "Contact");
  all("address", "Office Address", "Address with District & Pin Code", "Address of Company");
  all("email", "E-Mail ID", "Email ID of contact person"); all("gstin", "GST Registration No", "GSTIN");
  all("state", "State", "State/UT"); all("registeredState", "Registered State"); all("district", "Name of District");
  all("mixed", "Name & Address of the firm", "Contact Details", "Phone / Email", "Name and Mobile No", "Company Details");
  all(null, "Contact Person", "Name of Work", "Vendor Code", "Firm Registration No", "Capacity (kW)", "Status", "", "फर्म का नाम");
});

it("reads one sheet without asking the AI at all, and keeps the other columns", async () => {
  const page = sheet([["List of vendors of Maharashtra", "", "", "", "", ""], HEAD, ["1", "2", "3", "4", "5", "6"], ONE, TWO, HEAD, ["3", ...ONE.slice(1)]]);
  const list = source({ kind: "csv", state: null, hint: COLLECT_ALL });
  const plan = await planRecipe(list, [page], "r");
  expect(plan).toMatchObject({ mode: "table", state: "Maharashtra", columns: { name: 1, address: 2, phone: 3, email: 4 } });
  const result = await applyRecipe(list, plan, context(), [page]);
  if (result.status !== "ok") throw new Error(result.status);
  expect(result.records).toHaveLength(3);
  expect(result.records[0]).toMatchObject({ name: "Surya Kiran Solar", phone: "9000000001", email: "a@surya.example", state: "Maharashtra", metadata: "Capacity (kW): 50" });
  expect(result.records[1]).toMatchObject({ name: "Tejas Rooftop", email: null });
  expect(model).not.toHaveBeenCalled();
});

it("reads several sheets with other columns by code, and gives the AI only what is not a clear sheet", async () => {
  const a = sheet([HEAD, ONE, TWO]);
  const b = sheet([["Mobile", "Company"], ["9000000003", "Akash Green"]], "https://list.example/b.csv");
  const list = source({ kind: "csv", url: a.url, file_urls: [b.url] });
  const plan = await planRecipe(list, [a, b], "r");
  const both = await applyRecipe(list, plan, context(), [a, b]);
  expect(both.status === "ok" && both.records.map(({ name, phone, sourceUrl }) => [name, phone, sourceUrl])).toEqual([
    ["Surya Kiran Solar", "9000000001", a.url], ["Tejas Rooftop", "9000000002, 020-24567890", a.url], ["Akash Green", "9000000003", b.url]]);
  expect(model).not.toHaveBeenCalled();

  const pdf: SourcePage = { kind: "pdf", url: "https://list.example/c.pdf", text: "Nila Solar, Nashik", unreadablePages: [], scannedPages: [] };
  model.mockResolvedValueOnce(recipe({ mode: "ai" })).mockResolvedValue({ businesses: [business({ name: "Nila Solar", evidenceText: "Nila Solar, Nashik" })] });
  const mixed = source({ kind: "csv", url: a.url, file_urls: [pdf.url] });
  const result = await applyRecipe(mixed, await planRecipe(mixed, [a, pdf], "r"), context(), [a, pdf]);
  expect(result.status === "ok" && result.records.map(({ name }) => name)).toEqual(["Surya Kiran Solar", "Tejas Rooftop", "Nila Solar"]);
  for (const [{ prompt }] of model.mock.calls) expect(prompt.user).not.toContain("Tejas");
});

it("leaves everything that is not clear to the AI", () => {
  const plan = (rows: string[][], wish: string | null = null) => planColumns(sheet(rows), wish);
  expect(plan([HEAD, ONE])).not.toBeNull();
  // The admin wants only some of them.
  expect(plan([HEAD, ONE], "only rooftop installers")).toBeNull();
  // No headings, two names, one cell with everything, headings that do not fit the cells.
  expect(plan([ONE, TWO])).toBeNull();
  expect(plan([["Name", "Company", "Mobile"], ["Ravi", "Surya Solar", "9000000001"]])).toBeNull();
  expect(plan([["Name and Address", "Mobile"], ["Surya Solar, Pune", "9000000001"]])).toBeNull();
  expect(plan([["Company", "Mobile"], ["Surya Solar, Pune 411045", "9000000001"]])).toBeNull();
  expect(plan([["Company", "Mobile"], ["Surya Solar", "Pune"]])).toBeNull();
  // A second sheet with other columns, and headings in two rows.
  expect(plan([HEAD, ONE, ["Company", "Mobile", "", "", "", ""], ["Akash", "9000000003", "", "", "", ""]])).toBeNull();
  expect(plan([["Company", "Address", "", ""], ["", "", "Mobile", "Email"], ["Akash", "Pune", "9000000003", "a@b.example"]])).toBeNull();
});
