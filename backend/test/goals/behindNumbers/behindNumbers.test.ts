import { beforeEach, expect, it, vi } from "vitest";
import { divideAgain } from "../../../src/modules/goals/audience/audience";
import { behindGoal } from "../../../src/modules/goals/behindNumbers/behindNumbers";
import type { Row, Tables } from "../../helpers/fakeDb/fakeDb";

const { tables } = vi.hoisted(() => ({ tables: {} as Tables }));
vi.mock("../../../src/modules/goals/audience/audience", () => ({ divideAgain: vi.fn(), dividePreview: vi.fn() }));
vi.mock("../../../src/core/db/db", async () => {
  const { fakeDb, plainAnswers } = await import("../../helpers/fakeDb/fakeDb");
  return { ...plainAnswers, db: () => fakeDb(tables), audit: vi.fn(), DbError: class extends Error {} };
});

const company = (id: string, more: Row = {}): Row => ({
  id, name: id, phone: "9000000001", email: "a@x.in", address: "1 Main Road", district: "Warangal", state: "Telangana", pincode: "506002",
  website: null, trust_score: 50, latest_verdict: "strong", review_reasons: [], ...more,
});
const goal = (audience: Row | null) => { tables.runs = [{ id: "r1", status: "completed", error: null, created_at: new Date().toISOString(), heartbeat_at: null, audience }]; };

beforeEach(() => {
  vi.mocked(divideAgain).mockReset();
  tables.businesses = [company("best"), company("short", { email: null, pincode: null }), company("open", { review_reasons: ["phone conflict"] })];
});

it("gives the companies that were counted, each with its box and the reason", async () => {
  goal({ total: 3, who: { chosen: ["best"], incomplete: ["short"], needs_review: ["open"] } });
  const { countedNow, companies } = await behindGoal("r1");
  expect(countedNow).toBe(false);
  expect(companies.map(({ id, group, why }) => [id, group, why])).toEqual([
    ["open", "needs_review", "phone conflict"], ["short", "incomplete", "Missing: email, PIN code"], ["best", "chosen", null],
  ]);
  expect(divideAgain).not.toHaveBeenCalled();
  // The page needs no contact details, so they are not sent.
  expect(companies[0]).not.toHaveProperty("phone");
});

it("divides the companies of an older goal again, and says so", async () => {
  goal({ total: 1 });
  vi.mocked(divideAgain).mockResolvedValue({ in_campaign: ["best"] });
  expect(await behindGoal("r1")).toMatchObject({ countedNow: true, companies: [{ id: "best", group: "in_campaign" }] });
});
