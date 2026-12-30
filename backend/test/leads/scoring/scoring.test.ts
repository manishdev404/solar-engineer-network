import type { CheckName } from "@testabc/shared";
import { describe, expect, it } from "vitest";
import { type CheckRow, scoreBusiness } from "../../../src/modules/leads/scoring/scoring";

type Results = Partial<Record<CheckName, CheckRow["result"]>>;
const rows = (results: Results, by: CheckRow["checked_by"] = "ai", at = "2026-01-01"): CheckRow[] =>
  Object.entries(results).map(([name, result]) => ({
    check_name: name as CheckName, result, detail: "d", checked_by: by, checked_at: at,
  }));
const all: Results = { official_list: "pass", registration: "pass", address: "pass", reachable: "pass", activity: "pass" };

describe("scoreBusiness", () => {
  it("gives 100 when everything passes", () =>
    expect(scoreBusiness(rows(all), [])).toMatchObject({ score: 100, verdict: "strong" }));
  it("needs more than 55 of completed weight", () =>
    expect(scoreBusiness(rows({ official_list: "pass", registration: "pass" }), []))
      .toMatchObject({ score: null, verdict: "not_enough_evidence" }));
  it("scores at exactly 60, and unknown is not a fail", () =>
    expect(scoreBusiness(rows({ official_list: "pass", address: "pass", reachable: "pass", activity: "unknown" }), []))
      .toMatchObject({ score: 100, verdict: "strong" }));
  it("75 is strong", () =>
    expect(scoreBusiness(rows({ ...all, registration: "fail" }), [])).toMatchObject({ score: 75, verdict: "strong" }));
  it("70 is moderate and below 50 needs review", () => {
    expect(scoreBusiness(rows({ ...all, official_list: "fail" }), [])).toMatchObject({ score: 70, verdict: "moderate" });
    expect(scoreBusiness(rows({ ...all, official_list: "fail", registration: "fail" }), [])).toMatchObject({ score: 45, verdict: "needs_review" });
  });
  it("just below 75 is moderate", () =>
    // These weights can never give 74. The highest possible score below 75 is 60 / 85 = 71.
    expect(scoreBusiness(rows({ ...all, registration: "fail", activity: "unknown" }), []))
      .toMatchObject({ score: 71, verdict: "moderate" }));
  it("a conflict always needs review", () =>
    expect(scoreBusiness(rows(all), ["gstin conflict"])).toMatchObject({ score: 100, verdict: "needs_review" }));
  it("a human check wins over a newer AI check", () =>
    expect(scoreBusiness([...rows(all, "ai", "2026-02-01"), ...rows({ registration: "fail" }, "human")], []))
      .toMatchObject({ score: 75 }));
  it("uses the newest AI check", () =>
    expect(scoreBusiness([...rows({ registration: "fail" }, "ai", "2026-02-01"), ...rows(all)], [])).toMatchObject({ score: 75 }));
});
