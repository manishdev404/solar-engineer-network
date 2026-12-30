import { expect, it } from "vitest";
import { FAILURE_STAGES, LEAD_STAGES, missingFields, stageOf } from "../../src";

const lead = {
  phone: "9000000001", email: "a@b.in", address: "Baner", district: "Pune", state: "Maharashtra", pincode: "411045",
  latest_verdict: null, emailed_at: null, closed_as: null, opted_out_at: null,
  responded_at: null, needs_review: false, email_step: null,
};
const now = "2026-12-29T00:00:00Z";
it.each([
  [{ email: null }, "incomplete"], [{ email: null, latest_verdict: "strong" }, "incomplete"], [{}, "data_extracted"],
  [{ latest_verdict: "moderate" }, "ready"], [{ latest_verdict: "strong", needs_review: true, email_step: "to_check" }, "needs_review"],
  [{ latest_verdict: "strong", email_step: "to_check" }, "email_draft"], [{ latest_verdict: "strong", email_step: "approved" }, "email_approved"],
  [{ emailed_at: now, responded_at: now }, "replied"], [{ latest_verdict: "strong", emailed_at: now }, "email_sent"],
  [{ emailed_at: now, closed_as: "success" }, "closed_success"], [{ emailed_at: now, closed_as: "declined" }, "closed_declined"],
  [{ closed_as: "success", opted_out_at: now }, "closed_declined"],
])("%j is %s", (over, stage) => expect(stageOf({ ...lead, ...over })).toBe(stage));

it("names what is missing", () => expect(missingFields({ ...lead, email: null, pincode: "" })).toEqual(["email", "pincode"]));

it("shows every lead on one page only", () => {
  expect(LEAD_STAGES).toHaveLength(8);
  expect(LEAD_STAGES.filter((stage) => (FAILURE_STAGES as readonly string[]).includes(stage))).toEqual([]);
});
