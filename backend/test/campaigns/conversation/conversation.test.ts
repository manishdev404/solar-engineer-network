import { beforeEach, expect, it, vi } from "vitest";
import { withEmails } from "../../../src/modules/campaigns/conversation/conversation";
import type { CampaignMember } from "../../../src/modules/campaigns/members/members";
import type { Tables } from "../../helpers/fakeDb/fakeDb";

const tables = vi.hoisted((): Tables => ({}));
vi.mock("../../../src/core/env/env", () => ({ loadEnv: () => ({ UI_URL: "https://app.example" }) }));
vi.mock("../../../src/core/db/db", async () => {
  const { fakeDb, plainAnswers } = await import("../../helpers/fakeDb/fakeDb");
  return { db: () => fakeDb(tables), ...plainAnswers };
});
const members = [
  { id: "m1", status: "sent", group: "waiting", business: { id: "copy", name: "Surya (test copy)", is_test: true } },
  { id: "m2", status: "held", group: "prepared", business: { id: "real", name: "Surya", is_test: false } },
] as unknown as CampaignMember[];
const at = (hour: number) => `2026-12-30T${String(hour).padStart(2, "0")}:00:00Z`;
const email = (id: string, hour: number, more: object = {}) => ({ id, business_id: "copy", direction: "out", body: id, response: null, sent_at: at(hour), created_at: at(hour), ...more });
const reply = (id: string, hour: number, response: string | null) => email(id, hour, { direction: "in", response });
const draft = (id: string, hour: number) => email(id, hour, { sent_at: null });
const campaign = { status: "sent", approved_at: at(5) };
const first = async () => (await withEmails(campaign, members))[0]!;
beforeEach(() => { tables.lead_emails = []; });

it("gives the whole timeline since the approval, oldest first, and nothing for a real company", async () => {
  tables.lead_emails = [email("before", 1), reply("question", 8, "question"), email("first", 6), email("answer", 9), email("other", 9, { business_id: "x" })];
  const [copy, real] = await withEmails(campaign, members);
  expect(copy!.sent.map(({ id }) => id)).toEqual(["first", "question", "answer"]);
  expect(copy!.step).toBe("waiting");
  expect(real).toMatchObject({ sent: [], draft: null, step: "not_sent" });
});

it("shows a draft only while it still answers the last thing they wrote", async () => {
  tables.lead_emails = [email("first", 6), draft("reminder", 7)];
  expect(await first()).toMatchObject({ step: "remind", draft: { id: "reminder" } });
  tables.lead_emails.push(reply("yes", 8, "interested"));
  expect(await first()).toMatchObject({ step: "answer", draft: null });
  tables.lead_emails = [email("first", 6), reply("yes", 8, "interested"), draft("answer", 9)];
  expect(await first()).toMatchObject({ step: "answer", draft: { id: "answer" } });
});

it("has no timeline before the first email was sent", async () => {
  tables.lead_emails = [email("first", 6)];
  expect((await withEmails({ status: "approved", approved_at: at(5) }, members))[0]).toMatchObject({ sent: [], draft: null });
});
