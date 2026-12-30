import { beforeEach, expect, it, vi } from "vitest";
import { pickBest } from "../../../src/modules/goals/audience/audience";
import { useCurrentData } from "../../../src/modules/goals/useCurrent/useCurrent";
import type { Row, Tables } from "../../helpers/fakeDb/fakeDb";

const { tables } = vi.hoisted(() => ({ tables: {} as Tables }));
vi.mock("../../../src/modules/goals/audience/audience", () => ({ pickBest: vi.fn() }));
vi.mock("../../../src/core/db/db", async () => {
  const { fakeDb, plainAnswers } = await import("../../helpers/fakeDb/fakeDb");
  return { ...plainAnswers, db: () => fakeDb(tables), audit: vi.fn(), DbError: class extends Error {} };
});

const plan = { count: 2, businessTypes: [], districts: ["Warangal"], state: "Telangana", reliable: true, sourceIds: [], searchQueries: [], reasoning: "" };
const theRun = () => tables.runs![0]!;
const picks = (...counts: number[]) => counts.forEach((picked) => vi.mocked(pickBest).mockResolvedValueOnce({ picked } as never));

beforeEach(() => {
  vi.mocked(pickBest).mockReset();
  const run: Row = { id: "r1", goal: "Find 2", status: "failed", error: "The budget is used up", plan, created_at: new Date().toISOString(), heartbeat_at: null };
  tables.runs = [run];
  tables.run_steps = [];
});

it("ends a failed goal with the companies it has", async () => {
  picks(2);
  await useCurrentData("r1");
  expect(theRun()).toMatchObject({ status: "completed", error: null, plan: { reliable: true } });
  expect(tables.run_steps!.map(({ summary }) => summary)).toEqual(["A person continued with the current data: 2 companies"]);
});

it("drops the wish for proof only when nobody fits, and says so", async () => {
  picks(0, 1);
  await useCurrentData("r1");
  expect(theRun()).toMatchObject({ status: "completed", plan: { reliable: false, needs: [] } });
  expect(tables.run_steps![0]!.summary).toContain("1 company, also without enough proof");
});

it("changes nothing when no company can be used", async () => {
  picks(0, 0);
  await expect(useCurrentData("r1")).rejects.toMatchObject({ code: "NOBODY_READY" });
  expect(theRun()).toMatchObject({ status: "failed", error: "The budget is used up", plan: { reliable: true } });
});

it("is only for a failed goal with a plan", async () => {
  theRun().status = "running";
  await expect(useCurrentData("r1")).rejects.toMatchObject({ code: "NOT_FAILED" });
  Object.assign(theRun(), { status: "failed", plan: null });
  await expect(useCurrentData("r1")).rejects.toMatchObject({ code: "NO_PLAN" });
});
