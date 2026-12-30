import type { ExtractedBusiness } from "@testabc/shared";
import { beforeEach, expect, it, vi } from "vitest";
import { backend } from "../../../src/core/backendClient/backendClient";
import { callStructured, CostLimitError } from "../../../src/core/model/model";
import { applyRecipe } from "../../../src/datasets/applyRecipe/applyRecipe";
import { extractAll, missedText, textOf } from "../../../src/datasets/extractLoop/extractLoop";
import { business, fakeFetcher, recipe, source } from "../../helpers/helpers";

vi.mock("../../../src/core/model/model", () => ({ callStructured: vi.fn(), CostLimitError: class extends Error {}, TruncatedError: class extends Error {} }));
vi.mock("../../../src/core/backendClient/backendClient", () => ({ backend: { datasetFile: vi.fn() } }));
const model = vi.mocked(callStructured);
const how = { notes: null, wish: null };
const context = (limit?: number) => ({ fetcher: fakeFetcher({}), runId: "r", log: vi.fn(async () => {}), limit });
const part = (text: string, url = "https://a.example/") => ({ url, text, heading: "" });
const firm = (n: number) => `Firm${n}x Solar 90000${String(n).padStart(5, "0")}`;
const list = (count: number) => Array.from({ length: count }, (_, i) => firm(i)).join("\n");
const read = (line: string) => business({ name: line.split(" Solar")[0]!, evidenceText: line, phone: line.slice(-10) });
/** Answers with the entries in the text, at most `max` of them, like a model that gets lazy on a long list. */
const answerWith = (max = Infinity) => model.mockImplementation(async ({ prompt }) =>
  ({ businesses: (prompt.user.match(/Firm\d+x Solar \d{10}/g) ?? []).slice(0, max).map(read) }));
const names = (records: ExtractedBusiness[]) => new Set(records.map((record) => record.name)).size;

beforeEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); });

it("reads a long text to the end, however many pieces it needs", async () => {
  answerWith();
  const { records, stopped } = await extractAll([part(list(3000))], how, context());
  expect([names(records), records.length, stopped]).toEqual([3000, 3000, null]);
  expect(model.mock.calls.length).toBeGreaterThan(20);
});

it("asks again for the entries that the model left out", async () => {
  answerWith(5);
  expect(names((await extractAll([part(list(14))], how, context())).records)).toBe(14);
  expect(model).toHaveBeenCalledTimes(3);
});

it("stops asking when a second look finds nothing new", async () => {
  model.mockResolvedValue({ businesses: [] });
  expect(await extractAll([part("Office helpline 9000000001")], how, context())).toEqual({ records: [], stopped: null });
  expect(model).toHaveBeenCalledTimes(2);
});

it("keeps what it has at the cost limit, and says that it is not complete", async () => {
  answerWith();
  const real = model.getMockImplementation()!;
  let calls = 0;
  model.mockImplementation(async (options) => { if (++calls > 2) throw new CostLimitError("cost limit"); return real(options); });
  const { records, stopped } = await extractAll([part(list(1000))], how, context());
  expect(records.length).toBeGreaterThan(50);
  expect(stopped).toMatch(/^cost limit\. Pieces of the text that are left: \d+$/);
});

it("tries a failed piece again, and gives up when the AI is down", async () => {
  answerWith();
  const real = model.getMockImplementation()!;
  model.mockRejectedValueOnce(new Error("bad answer")).mockImplementation(real);
  expect(await extractAll([part(list(300))], how, context())).toMatchObject({ stopped: null, records: { length: 300 } });
  model.mockReset().mockRejectedValue(new Error("AI is down"));
  vi.stubEnv("LIST_PIECES_AT_ONCE", "4");
  expect((await extractAll([part(list(3000))], how, context())).stopped).toContain("AI is down");
  // Four pieces at once, and then only one at a time.
  expect(model).toHaveBeenCalledTimes(6);
});

it("shows some records of every source in a test", async () => {
  answerWith();
  const { records } = await extractAll([part(list(50)), part(list(50), "https://b.example/")], how, context(10));
  expect(records.map((record) => record.sourceUrl).sort()).toEqual([...Array(5).fill("https://a.example/"), ...Array(5).fill("https://b.example/")]);
});

it("only calls text missed when it has contact details", () => {
  const known = [read(firm(1))];
  expect(missedText(`LIST OF VENDORS\n${firm(1)}`, known)).toBeNull();
  expect(missedText(`${firm(1)}\n${firm(2)}`, known)).toBe(firm(2));
});

it("repeats the column names of a sheet above every piece", () =>
  expect(textOf({ kind: "csv", url: "u", text: "", rows: [["Name", "Class"], ["Surya", ""]] })).toEqual({ heading: "Name | Class", text: "Surya | -" }));

it("reads a web page and a file as one dataset, and links each business to its own source", async () => {
  answerWith();
  const file = "http://localhost:3000/dataset-files/11111111-1111-4111-8111-111111111111/list.csv";
  vi.mocked(backend.datasetFile).mockResolvedValue(Buffer.from(`Entry\n${firm(1)}\n${firm(2)}`));
  const url = "https://list.example/list";
  const ctx = { ...context(), fetcher: fakeFetcher({ [url]: `<p>${firm(1)}</p>` }) };
  const result = await applyRecipe(source({ file_urls: [file] }), recipe(), ctx);
  if (result.status !== "ok") throw new Error(result.status);
  expect(result.records.map((record) => [record.name, record.sourceUrl])).toEqual([["Firm1x", url], ["Firm1x", file], ["Firm2x", file]]);
  const half = await applyRecipe(source({ file_urls: [file] }), recipe(), { ...ctx, fetcher: fakeFetcher({}) });
  expect(half).toMatchObject({ status: "ok", incomplete: expect.stringContaining("https://list.example/list (http_404)") });
});

it("joins the two halves of an entry that was cut between two pieces", async () => {
  model.mockResolvedValueOnce({ businesses: [
    business({ name: "Asha Solar", evidenceText: "Asha Solar", address: null }),
    business({ name: "Asha Solar", evidenceText: "Asha Solar Baner 9000000001", phone: "9000000001", address: "Baner" }),
    business({ name: "Asha Solar", evidenceText: "Asha Solar Wakad 9000000002", phone: "9000000002" }) ] }).mockResolvedValue({ businesses: [] });
  const { records } = await extractAll([part("Asha Solar\nBaner 9000000001\nAsha Solar\nWakad 9000000002")], how, context());
  expect(records.map((record) => [record.phone, record.address])).toEqual([["9000000001", "Baner"], ["9000000002", null]]);
});

it("keeps every contract of one company, even when only its place in the list is different", async () => {
  const rows = ["1 Asha Solar 9000000001 10 kW", "2 Tejas Solar 9000000002 5 kW", "3 Asha Solar 9000000001 50 kW", "4 Asha Solar 9000000001 WO-7788 WO-7799"];
  const asha = (row: string, number: string | null = null) => business({ name: "Asha Solar", phone: "9000000001", evidenceText: row,
    contract: number ? { number, work: null, authority: null, value: null, date: null } : null });
  model.mockResolvedValueOnce({ businesses: [
    asha(rows[0]!), asha(rows[0]!.slice(2)), business({ name: "Tejas Solar", phone: "9000000002", evidenceText: rows[1]! }), asha(rows[2]!), asha(rows[3]!, "WO-7788"), asha(rows[3]!, "WO-7799"),
  ] }).mockResolvedValue({ businesses: [] });
  const { records } = await extractAll([part(rows.join("\n"))], how, context());
  expect(records.map((record) => [record.evidenceText, record.contract?.number ?? null])).toEqual([
    [rows[0], null], [rows[1], null], [rows[2], null], [rows[3], "WO-7788"], [rows[3], "WO-7799"]]);
});

it("keeps the pieces that worked when another one of the same moment fails", async () => {
  answerWith();
  const real = model.getMockImplementation()!;
  model.mockResolvedValueOnce({ businesses: [] }).mockRejectedValueOnce(new Error("slow")).mockImplementation(real);
  expect(await extractAll([part(list(300))], how, context())).toMatchObject({ stopped: null, records: { length: 300 } });
});

it("completes an email that was cut at the end of a piece from the whole text", async () => {
  model.mockResolvedValue({ businesses: [business({ name: "Asha Solar", evidenceText: "Asha Solar asha@gm", email: "asha@gm" })] });
  const { records } = await extractAll([part("Asha Solar asha@gm\nail.com\nTejas Solar")], how, context());
  expect(records.map((record) => record.email)).toEqual(["asha@gmail.com"]);
});

it("starts the next piece as soon as any piece is read, and never waits for the slowest one", async () => {
  answerWith();
  const real = model.getMockImplementation()!;
  vi.stubEnv("LIST_PIECES_AT_ONCE", "2");
  let finishSlow = () => {};
  const slow = new Promise<void>((done) => { finishSlow = done; });
  let others = 0;
  model.mockImplementation(async (options) => {
    if (options.prompt.user.includes(firm(0))) await slow;
    else if (++others === 6) finishSlow();
    return real(options);
  });
  expect(await extractAll([part(list(1000))], how, context())).toMatchObject({ stopped: null, records: { length: 1000 } });
  expect(others).toBeGreaterThanOrEqual(6);
});

it("still takes the answers that are on the way when it has to stop", async () => {
  answerWith();
  const real = model.getMockImplementation()!;
  vi.stubEnv("LIST_PIECES_AT_ONCE", "3");
  let calls = 0;
  model.mockImplementation(async (options) => {
    if (++calls === 1) throw new CostLimitError("cost limit");
    await new Promise((done) => setTimeout(done, 5));
    return real(options);
  });
  const { records, stopped } = await extractAll([part(list(1000))], how, context());
  expect(calls).toBe(3);
  expect(records.length).toBeGreaterThan(100);
  expect(stopped).toMatch(/^cost limit/);
});
