import { beforeEach, expect, it, vi } from "vitest";
import { startBatch } from "../../../src/modules/leads/completion/completion";
import { listLeads } from "../../../src/modules/leads/list/list";
import { startRun } from "../../../src/modules/runs/service/runs.service";

const store = vi.hoisted(() => ({ running: [] as unknown[], writes: [] as [string, string, unknown][] }));
vi.mock("../../../src/modules/leads/list/list", () => ({ listLeads: vi.fn() }));
vi.mock("../../../src/modules/runs/service/runs.service", () => ({ startRun: vi.fn() }));
vi.mock("../../../src/core/db/db", () => ({
  maybe: async (query: unknown) => query, must: async (query: unknown) => query,
  db: () => ({ from: (table: string) => ({
    select: () => ({ eq: () => ({ in: () => ({ gt: () => ({ limit: () => store.running }) }) }) }),
    update: (row: unknown) => { store.writes.push([table, "update", row]); return { eq: () => null }; },
    insert: (row: unknown) => { store.writes.push([table, "insert", row]); return { select: () => ({ single: () => ({ id: "run1" }) }) }; },
  }) }),
}));
const leads = [{ id: "a", state: null, district: null, pincode: "400058" }, { id: "b", state: "Telangana", district: null, pincode: null }];
beforeEach(() => { vi.clearAllMocks(); store.running = []; store.writes = []; vi.mocked(listLeads).mockResolvedValue(leads as never); });

it("starts one run with the leads of the place, after filling in what the PIN code proves", async () => {
  expect(await startBatch({ size: 10, state: "Telangana" }, "me")).toBe("run1");
  expect(listLeads).toHaveBeenCalledWith(expect.objectContaining({ place: { state: "Telangana" }, limit: 10 }));
  expect(store.writes[0]).toEqual(["businesses", "update", expect.objectContaining({ state: "Maharashtra" })]);
  expect(store.writes.at(-1)).toEqual(["run_leads", "insert", [{ run_id: "run1", business_id: "a" }, { run_id: "run1", business_id: "b" }]]);
  expect(startRun).toHaveBeenCalledWith("run1", "Look again for 2 companies of the failure list, Telangana", { completeLeads: true });
});

it("refuses a second batch while one is running, and an empty one", async () => {
  store.running = [{ id: "x" }];
  await expect(startBatch({ size: 10 }, "me")).rejects.toThrow("still running");
  store.running = [];
  vi.mocked(listLeads).mockResolvedValue([]);
  await expect(startBatch({ size: 10 }, "me")).rejects.toThrow("No company");
  expect(startRun).not.toHaveBeenCalled();
});

it("looks only for the companies that the filters show", async () => {
  await startBatch({ size: 10, datasetId: "d1", search: "asha" }, "me");
  expect(listLeads).toHaveBeenCalledWith(expect.objectContaining({ place: {}, datasetId: "d1", search: "asha", limit: 10 }));
});
