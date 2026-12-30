import { beforeEach, expect, it, vi } from "vitest";
import { callAi } from "../../../src/core/aiClient/aiClient";
import { listDatasets, runDataset } from "../../../src/modules/datasets/service/datasets.service";

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
let run = { id: "r1", status: "running", created_at: ago(30), heartbeat_at: ago(1), plan: { datasetId: "d1", filter: null } };
const inserted = vi.fn();

vi.mock("../../../src/core/aiClient/aiClient", () => ({ callAi: vi.fn(async () => ({})) }));
/** A small stand-in for Supabase: it knows one list and one run. */
vi.mock("../../../src/core/db/db", () => {
  const query = (table: string) => {
    let change: Record<string, unknown> | undefined;
    let statuses: string[] | undefined;
    const answer = () => {
      if (table === "data_sources") return [{ id: "d1", name: "List" }];
      if (table !== "runs") return [];
      if (change) Object.assign(run, change);
      return !statuses || statuses.includes(run.status) ? [run] : [];
    };
    const chain: Record<string, unknown> = {
      single: async () => (table === "runs" ? { id: "r2" } : answer()[0]), maybeSingle: async () => answer()[0],
      then: (done: (rows: unknown) => unknown) => Promise.resolve(answer()).then(done),
      in: (_column: string, values: string[]) => { statuses = values; return chain; },
      update: (values: Record<string, unknown>) => { change = values; return chain; },
      insert: (values: unknown) => { inserted(values); return chain; },
    };
    for (const name of ["select", "eq", "order", "limit", "not"]) chain[name] = () => chain;
    return chain;
  };
  return { db: () => ({ from: query }), must: async (q: unknown) => q, maybe: async (q: unknown) => q, audit: vi.fn(), DbError: class extends Error {} };
});

beforeEach(() => {
  vi.clearAllMocks();
  run = { ...run, status: "running", heartbeat_at: ago(1) };
});

it("refuses a second run of a list that is being extracted", async () => {
  await expect(runDataset("d1", null, "u")).rejects.toMatchObject({ code: "ALREADY_RUNNING" });
  expect(inserted).not.toHaveBeenCalled();
  expect((await listDatasets())[0]?.last_run?.status).toBe("running");
});

it("ends a run that gave no sign of life, so that the list is not blocked forever", async () => {
  run.heartbeat_at = ago(25 * 60);
  expect((await listDatasets())[0]?.last_run?.status).toBe("failed");
  run = { ...run, status: "running" };
  expect(await runDataset("d1", null, "u")).toBe("r2");
  expect(callAi).toHaveBeenCalledOnce();
});
