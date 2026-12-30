import { LEAD_STAGES } from "@testabc/shared";
import { expect, it } from "vitest";
import { clauseWithTalks, type Talk, withTalk } from "../../../src/modules/leads/talk/talk";

const talk = (company: string, more: Partial<Talk> = {}): Talk => ({
  id: `copy-${company}`, copy_of: company, email_step: null, emailed_at: "2026-12-30", closed_as: null, closed_at: null, opted_out_at: null, responded_at: null, response: null, response_level: null, ...more,
});
const yes = talk("yes", { responded_at: "2026-12-30", response: "interested" });
const all = [talk("silent"), yes, talk("joined", { closed_as: "success" }), talk("gone", { opted_out_at: "2026-12-30" })];
const found = (...asked: [stages: Parameters<typeof clauseWithTalks>[2], response?: Parameters<typeof clauseWithTalks>[3]]) => /,id\.in\.\((.*)\)$/.exec(clauseWithTalks("OWN", all, ...asked))?.[1] ?? "";

it("finds a company at the step of its conversation, and no longer at its old one", () => {
  expect(clauseWithTalks("OWN", all, ["ready"])).toBe("and(id.not.in.(silent,yes,joined,gone),or(OWN))");
  expect(found(["replied"])).toBe("yes");
  expect(found(["email_sent"])).toBe("silent");
  expect(found(["closed_success"])).toBe("joined");
  expect(found(["closed_declined"])).toBe("gone");
  expect(found(LEAD_STAGES)).toBe("silent,yes,joined,gone");
});

it("also filters by what they answered", () => {
  expect(found(LEAD_STAGES, "interested")).toBe("yes");
  expect(found(LEAD_STAGES, "waiting")).toBe("silent");
  expect(found(["ready"], "interested")).toBe("");
});

it("changes nothing when there is no conversation yet", () => {
  expect(clauseWithTalks("OWN", [], ["ready"])).toBe("OWN");
  expect(withTalk({ id: "a", response: null }, null)).toEqual({ id: "a", response: null, talk_id: null });
});

it("keeps the data of the company and takes only the conversation from the copy", () => {
  const company = { id: "yes", name: "Surya Solar", phone: "9000000001", emailed_at: null, response: null };
  expect(withTalk(company, yes)).toMatchObject({ id: "yes", name: "Surya Solar", phone: "9000000001", emailed_at: "2026-12-30", response: "interested", talk_id: "copy-yes" });
});
