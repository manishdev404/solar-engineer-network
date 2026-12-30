import { continuationText } from "@testabc/shared";
import { beforeEach, expect, it, vi } from "vitest";
import { callAi } from "../../../src/core/aiClient/aiClient";
import { runDataset } from "../../../src/modules/datasets/service/datasets.service";
import { continuationOfRun, continueFromFailure } from "../../../src/modules/runs/continuation/continuation";
import { countedCost, getRun } from "../../../src/modules/runs/service/runs.service";
import type { Row, Tables } from "../../helpers/fakeDb/fakeDb";

const { tables } = vi.hoisted(() => ({ tables: {} as Tables }));
vi.mock("../../../src/core/aiClient/aiClient", () => ({ callAi: vi.fn() }));
vi.mock("../../../src/core/db/db", async () => {
  const { fakeDb, plainAnswers } = await import("../../helpers/fakeDb/fakeDb");
  return { ...plainAnswers, db: () => fakeDb(tables), audit: vi.fn(), DbError: class extends Error {} };
});

const LIST = "6f1c1b1e-0c0a-4c53-9a53-0d8f3c1f4a11";
const source = { url: "https://list.example/", files: [], prompt: "all", broken: false };
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const run = (over: Row = {}): Row => ({
  id: "r1", goal: "Run dataset", status: "failed", error: "Failed at step 3 (Look on the map): The backend replied 500",
  plan: { datasetId: LIST, filter: null, source }, created_at: ago(30), heartbeat_at: ago(5), ...over,
});
let line = 0;
const step = (node: string, summary: string, detail: Row = {}): Row => ({ id: ++line, run_id: "r1", node, summary, detail, status: "ok", cost_usd: 0, tokens_in: 0, tokens_out: 0 });
const started = () => vi.mocked(callAi).mock.calls.map(([path, body]): [string, Row] => [path, body as Row]);
const theRun = () => tables.runs!.find((one) => one.id === "r1")!;
const text = async () => { const next = await continuationOfRun(theRun() as never); return next && continuationText(next); };

beforeEach(() => {
  vi.clearAllMocks();
  tables.runs = [run()];
  tables.run_steps = [];
  tables.run_leads = Array.from({ length: 57 }, (_, i) => ({ run_id: "r1", business_id: String(i) }));
  tables.data_sources = [{ id: LIST, name: "List", url: source.url, file_urls: [], hint: "all", status: "draft" }];
  tables.businesses = [];
  vi.mocked(callAi).mockResolvedValue({ accepted: true });
});

it("continues the same failed run with its saved progress, and says so in its log", async () => {
  expect(await text()).toBe("Steps 1-2 done, 57 companies saved. Failed at step 3: The backend replied 500");
  await continueFromFailure("r1");
  expect(started()).toEqual([["/datasets/run", expect.objectContaining({ runId: "r1", part: 0, missing: false, saved: false })]]);
  expect(tables.runs).toHaveLength(1);
  expect(theRun()).toMatchObject({ status: "queued", error: null });
  expect(tables.run_steps!.map((one) => one.summary)).toEqual(["Continue from failure: going on at step 3. What is finished is not done again"]);
});

it("has nothing to continue in a run that went to its end, also in an older one that was saved as failed", async () => {
  const left = "Failed at step 4 (Websites and web): 7 companies could not be looked up";
  for (const over of [{ status: "completed", error: null }, { status: "completed", error: left }, { error: left }]) {
    tables.runs = [run(over)];
    await expect(continueFromFailure("r1")).rejects.toMatchObject({ code: "NOTHING_LEFT" });
    expect((await getRun("r1")).status).toBe("completed");
  }
  expect(started()).toEqual([]);
});

it("starts at step 1 when the list has changed, and writes the reason in the log", async () => {
  const changes: [Row, string][] = [
    [{ hint: "only rooftop" }, "The prompt has changed"], [{ url: "https://new.example/" }, "The web address has changed"],
    [{ file_urls: ["https://x.example/a.pdf"] }, "The files have changed"], [{ status: "broken" }, "The page has another layout"],
  ];
  const [dataset] = tables.data_sources!;
  for (const [change, reason] of changes) {
    tables.runs = [run()];
    tables.data_sources = [{ ...dataset, ...change }];
    expect(await text()).toContain(`${reason}, so it starts again at step 1`);
    await continueFromFailure("r1");
    expect(started().at(-1)![1]).toMatchObject({ part: 1 });
    expect(started().at(-1)![1].saved).toBeUndefined();
    expect(tables.run_steps!.at(-1)).toMatchObject({ summary: `Continue from failure: ${reason}, so this starts again at step 1`, detail: { startsAt: 1 } });
    // The new state of the list is kept, so the next click goes on with it.
    Object.assign(theRun(), { status: "failed", error: "Failed at step 4 (Websites and web): x" });
    await continueFromFailure("r1");
    expect(started().at(-1)![1]).toMatchObject({ part: 1 });
  }
});

it("starts the work only once for two quick clicks", async () => {
  const both = await Promise.allSettled([continueFromFailure("r1"), continueFromFailure("r1")]);
  expect(both.map((one) => one.status).sort()).toEqual(["fulfilled", "rejected"]);
  await expect(continueFromFailure("r1")).rejects.toMatchObject({ code: "ALREADY_RUNNING" });
  expect(started()).toHaveLength(1);
});

it("lets only one of 'Extract again' and 'Continue from failure' start, and only one new run", async () => {
  const both = await Promise.allSettled([runDataset(LIST, null, "u"), continueFromFailure("r1")]);
  expect(both.map((one) => one.status).sort()).toEqual(["fulfilled", "rejected"]);
  expect(started()).toHaveLength(1);
  vi.mocked(callAi).mockClear();
  tables.runs = [run()];
  await Promise.allSettled([runDataset(LIST, null, "u"), runDataset(LIST, null, "u")]);
  expect(tables.runs).toHaveLength(2);
  expect(started()).toHaveLength(1);
});

it("'Extract again' makes a new run that starts at step 1", async () => {
  const id = await runDataset(LIST, null, "u");
  expect(id).not.toBe("r1");
  const [, body] = started()[0]!;
  expect(body).toMatchObject({ runId: id });
  expect([body.part, body.saved, body.missing]).toEqual([undefined, undefined, undefined]);
  expect(tables.runs!.at(-1)!.plan).toEqual({ datasetId: LIST, filter: null, source });
});

it("does not continue a run that a newer one has replaced, but a run for one place replaces nothing", async () => {
  const newer = (filter: unknown) => run({ id: "r2", status: "completed", error: null, created_at: ago(1), plan: { datasetId: LIST, filter } });
  tables.runs = [run(), newer(null)];
  expect(await text()).toBeNull();
  await expect(continueFromFailure("r1")).rejects.toMatchObject({ code: "NOTHING_LEFT" });
  tables.runs = [run(), newer({ state: "Telangana", district: null, pincode: null })];
  expect(await text()).toContain("Failed at step 3");
});

it("starts an old run at step 3 only when its log proves that all of it was saved", async () => {
  const old = { plan: { datasetId: LIST, filter: null }, error: "The AI service stopped" };
  const saved = async (...lines: Row[]) => {
    tables.runs = [run(old)];
    tables.run_steps = lines;
    await continueFromFailure("r1");
    return started().at(-1)![1].saved;
  };
  const read = step("dataset", "Reading all of List");
  const good = step("dataset", "Finished: 57 new companies, 0 known already, 0 possible duplicates");
  expect(await saved(read, good, step("map", "Looking up"))).toBe(true);
  expect(await saved(read, step("dataset", "Finished: 56 new companies, 0 known already, 0 possible duplicates, 1 not saved"))).toBe(false);
  expect(await saved(read, step("dataset", "Stopped at page 7 of List: http_500"), good)).toBe(false);
  expect(await saved(good, step("dataset", "Reading all of List"))).toBe(false);
  expect(await saved(read)).toBe(false);
  old.error = "The businesses found so far are saved, but the data is not complete: cost limit";
  expect(await saved(read, good)).toBe(false);
});

it("finds the step of a run that could not say it itself", async () => {
  const error = "The AI service stopped";
  const at = async (...lines: Row[]) => {
    tables.runs = [run({ error })];
    tables.run_steps = lines;
    return ((await continuationOfRun(theRun() as never)) as { step: number }).step;
  };
  const [read, matched] = [step("dataset", "Reading all of List"), step("dataset", "Read 57 records, 57 match", { leftOut: {} })];
  expect(await at()).toBe(1);
  expect(await at(read)).toBe(1);
  expect(await at(read, matched)).toBe(2);
  expect(await at(read, matched, step("map", "x"))).toBe(3);
  expect(await at(read, matched, step("map", "x"), step("enrich", "x"))).toBe(4);
  expect(await at(read, matched, step("analyst", "x"))).toBe(5);
});

it("gives a list its cost limit once more after the click, but not after a stop of the server", async () => {
  tables.run_steps = [{ ...step("dataset", "a"), cost_usd: 1 }, step("continue", "Continue from failure"), { ...step("dataset", "b"), cost_usd: 0.25 }, step("resume", "The server was stopped"), { ...step("enrich", "c"), cost_usd: 0.5 }];
  expect(await countedCost("r1")).toBe(0.75);
});

it("still continues a failed goal and a failed batch as before", async () => {
  tables.runs = [run({ plan: { completeLeads: true }, error: "Failed at step 4 (Websites and web): x" })];
  await continueFromFailure("r1");
  expect(started()).toEqual([["/leads/complete", { runId: "r1" }]]);
  tables.runs = [run({ plan: { count: 20 }, status: "completed", error: null })];
  await expect(continueFromFailure("r1")).rejects.toMatchObject({ code: "NOT_FAILED" });
});

it("names the first step that has not ended when the steps worked at the same time", async () => {
  tables.runs = [run({ error: "The AI service stopped" })];
  const read = step("dataset", "Reading all of List", { startsAt: 1 });
  const both = [step("map", "Looking up 57 companies on the map", { together: true }), step("enrich", "Looking for more details", { together: true }), step("analyst", "Checked one")];
  tables.run_steps = [read, ...both];
  expect(await text()).toContain("Failed at step 3:");
  tables.run_steps.push(step("map", "Found 9 of 57 companies on the map", { finished: true }), step("analyst", "Checked another"));
  expect(await text()).toContain("Failed at step 4:");
});
