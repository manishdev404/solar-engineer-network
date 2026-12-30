import { beforeEach, expect, it, vi } from "vitest";
import { callAi } from "../../../src/core/aiClient/aiClient";
import { continueRuns } from "../../../src/modules/runs/continueRuns/continueRuns";

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const LIST = "6f1c1b1e-0c0a-4c53-9a53-0d8f3c1f4a11";
type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
const active: string[] = [];

vi.mock("../../../src/core/aiClient/aiClient", () => ({ callAi: vi.fn() }));
/** A small stand-in for Supabase that really filters, because the filters are what is tested here. */
vi.mock("../../../src/core/db/db", () => {
  const valueOf = (row: Row, column: string) => {
    const [name = "", key] = column.split("->>");
    const value = key ? (row[name] as Row | null)?.[key] : row[name];
    return key && value !== undefined && value !== null ? String(value) : value;
  };
  const query = (table: string) => {
    let rows = tables[table] ?? [];
    let change: Row | undefined;
    const answer = () => rows.map((row) => (change ? Object.assign(row, change) : row));
    const where = (keep: (row: Row) => boolean) => { rows = rows.filter(keep); return chain; };
    const chain = {
      select: () => chain, order: () => chain, limit: () => chain,
      eq: (column: string, value: unknown) => where((row) => valueOf(row, column) === value),
      in: (column: string, values: unknown[]) => where((row) => values.includes(row[column])),
      gt: (column: string, value: string) => where((row) => String(row[column]) > value),
      or: () => where((row) => ["queued", "running"].includes(String(row.status))
        || (row.status === "failed" && ["The AI service stopped", "The backend is not reachable"].includes(String(row.error)))),
      update: (values: Row) => { change = values; return chain; },
      insert: (row: Row) => { (tables[table] ??= []).push({ created_at: new Date().toISOString(), ...row }); return chain; },
      single: async () => answer()[0], maybeSingle: async () => answer()[0] ?? null,
      then: (done: (all: Row[]) => unknown) => Promise.resolve(answer()).then(done),
    };
    return chain;
  };
  return { db: () => ({ from: query }), must: async (q: unknown) => q, maybe: async (q: unknown) => q, DbError: class extends Error {} };
});

const run = (over: Row = {}): Row => ({
  id: "r1", goal: "Run dataset", status: "running", error: null, plan: { datasetId: LIST, filter: null }, created_at: ago(30), heartbeat_at: ago(5), ...over,
});
const started = () => vi.mocked(callAi).mock.calls.filter(([path]) => path !== "/runs/active").map(([path, body]) => [path, (body as Row).runId]);

beforeEach(() => {
  vi.clearAllMocks();
  active.length = 0;
  tables.runs = [run()];
  tables.run_steps = [];
  tables.data_sources = [{ id: LIST, name: "List" }];
  vi.mocked(callAi).mockImplementation(async (path) => (path === "/runs/active" ? { runIds: active } : { accepted: true }));
});

it("continues a run that was lost when the server stopped, and says so in its log", async () => {
  await continueRuns();
  expect(started()).toEqual([["/datasets/run", "r1"]]);
  expect(tables.runs?.[0]).toMatchObject({ status: "queued", error: null });
  expect(tables.run_steps?.[0]).toMatchObject({ node: "resume", summary: expect.stringContaining("Continuing where it stopped") });
  // It has a new sign of life now, so the next turn leaves it alone.
  await continueRuns();
  expect(started()).toHaveLength(1);
});

it("leaves a run alone that the AI service works on, or that has just started", async () => {
  active.push("r1");
  await continueRuns();
  active.length = 0;
  tables.runs = [run({ created_at: ago(0), heartbeat_at: null })];
  await continueRuns();
  expect(started()).toEqual([]);
});

it("waits while the AI service is still down", async () => {
  vi.mocked(callAi).mockRejectedValue(new Error("down"));
  await continueRuns();
  expect(tables.runs?.[0]).toMatchObject({ status: "running" });
});

it("also continues a goal, a batch, and a run that ended only because a service was gone", async () => {
  tables.runs = [run({ id: "goal", goal: "Find installers", plan: { count: 20 } }), run({ id: "batch", plan: { completeLeads: true } }),
    run({ id: "lost", status: "failed", error: "The backend is not reachable" })];
  await continueRuns();
  expect(started()).toEqual([["/runs", "goal"], ["/leads/complete", "batch"], ["/datasets/run", "lost"]]);
});

it("does not touch a run with a real problem, or one from days ago", async () => {
  tables.runs = [run({ status: "failed", error: "The layout has changed" }), run({ id: "r2", heartbeat_at: ago(25 * 60) })];
  await continueRuns();
  expect(callAi).not.toHaveBeenCalled();
});

it("continues only the newest run of a list, so nothing is paid for twice", async () => {
  tables.runs = [run({ id: "new", created_at: ago(20) }), run({ id: "old", created_at: ago(40) })];
  await continueRuns();
  expect(started()).toEqual([["/datasets/run", "new"]]);
  expect(tables.runs[1]).toMatchObject({ status: "failed", error: expect.stringContaining("newer run") });
});

it("stops trying when the work itself seems to stop the server", async () => {
  tables.run_steps = Array.from({ length: 5 }, () => ({ run_id: "r1", node: "resume", created_at: ago(10) }));
  await continueRuns();
  expect(started()).toEqual([]);
  expect(tables.runs?.[0]).toMatchObject({ status: "failed", error: expect.stringContaining("Continue from failure") });
});

it("continues every run from the map, because a newer one has other companies", async () => {
  const plan = (id: string) => ({ mapPlaces: { state: "Maharashtra", district: "Pune", pincode: null, placeIds: [id] } });
  tables.runs = [run({ plan: plan("a") }), run({ id: "r2", plan: plan("b"), created_at: ago(20) })];
  await continueRuns();
  expect(started()).toEqual([["/map/save", "r1"], ["/map/save", "r2"]]);
});
