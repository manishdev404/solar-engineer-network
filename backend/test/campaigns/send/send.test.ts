import { beforeEach, expect, it, vi } from "vitest";
import { resultsOf } from "../../../src/modules/campaigns/metrics/metrics";
import { sendSegment } from "../../../src/modules/campaigns/send/send";
import type { Tables } from "../../helpers/fakeDb/fakeDb";

const { tables, nudgeQueue, inbox } = vi.hoisted(() => ({ tables: {} as Tables, nudgeQueue: vi.fn(), inbox: { value: null as string | null } }));
vi.mock("../../../src/modules/campaigns/mailer/mailer", () => ({
  testInbox: () => inbox.value, checkMailerReady: () => inbox.value, isAllowedTester: (email: string) => email === "me@example.com", newMessageId: () => `<${Math.random()}@x>`,
}));
vi.mock("../../../src/modules/emails/queue/queue", () => ({ nudgeQueue, QUEUED: { delivery: "queued" } }));
vi.mock("../../../src/core/env/env", () => ({ loadEnv: () => ({ ALLOWED_TEST_EMAILS: ["me@example.com"], UI_URL: "https://app.example" }) }));
vi.mock("../../../src/core/db/db", async () => {
  const { fakeDb, plainAnswers } = await import("../../helpers/fakeDb/fakeDb");
  class DbError extends Error { constructor(message: string, readonly code?: string) { super(message); } }
  // The real table refuses the same message for the same company twice.
  const db = () => {
    const fake = fakeDb(tables);
    return { ...fake, from: (table: string) => {
      const chain = fake.from(table);
      if (table !== "messages") return chain;
      return { ...chain, insert: (row: Record<string, unknown>) => {
        if (tables.messages!.some((one) => one.campaign_member_id === row.campaign_member_id && one.kind === row.kind)) throw new DbError("duplicate", "23505");
        return chain.insert(row);
      } };
    } };
  };
  return { db, ...plainAnswers, audit: vi.fn(), DbError };
});

const company = { id: "b1", name: "ASHA SOLAR", email: "me@example.com", language: "te", is_test: true, opted_out_at: null, closed_as: null, district: "Warangal", kind: "installer", latest_verdict: null, business_sources: [] };
const member = (id: string, more: object = {}, own: object = {}) => ({ id, campaign_id: "c1", business_id: `b-${id}`, token: `t-${id}`, status: "pending", hold_reason: null, response: null, response_text: null, ...own, businesses: { ...company, id: `b-${id}`, ...more } });
beforeEach(() => {
  inbox.value = null;
  nudgeQueue.mockReset();
  Object.assign(tables, {
    campaigns: [{ id: "c1", status: "approved", ended_at: null }], messages: [], message_events: [],
    lead_emails: [], businesses: [],
    campaign_members: [member("m1"), member("m2", { name: "Real Solar", is_test: false, email: "real@company.in" })],
    campaign_templates: [["en", "first", "Hello"], ["te", "first", "Namaskaram"], ["te", "follow_up", "Malli"]]
      .map(([language, kind, text]) => ({ campaign_id: "c1", language, kind, subject: `S ${text}`, body: `${text} body` })),
  });
});
const send = () => sendSegment("c1", "me");
const statusOf = (id: string) => tables.campaign_members!.find((one) => one.id === id)!.status;

it("records the message for the test entry only, and says that a real company was not contacted", async () => {
  expect(await send()).toEqual({ recorded: 1, queued: 0, prepared: 1, already: 0, skipped: [] });
  expect(nudgeQueue).not.toHaveBeenCalled();
  expect(tables.messages).toMatchObject([{ campaign_member_id: "m1", channel: "shared", kind: "first", language: "te", sent_at: expect.any(String), metadata: { subject: "S Namaskaram" } }]);
  expect(String(tables.messages![0]!.body)).toContain("https://app.example/register/t-m1");
  // Also in the conversation, so that a follow-up can go on from it.
  expect(tables.lead_emails).toMatchObject([{ business_id: "b-m1", direction: "out", sent_by: "person", message_id: null, language: "te" }]);
  expect(tables.message_events).toMatchObject([{ event: "sent" }]);
  expect([statusOf("m1"), statusOf("m2")]).toEqual(["sent", "held"]);
  expect(tables.campaigns![0]).toMatchObject({ status: "sent" });
});

it("does nothing twice", async () => {
  await send();
  expect(await send()).toMatchObject({ recorded: 0, already: 1 });
  expect(tables.messages).toHaveLength(1);
  expect(tables.message_events).toHaveLength(1);
});

it("uses English when the language of a test entry is not in the campaign", async () => {
  Object.assign(tables.campaign_members![0]!.businesses as object, { language: "hi" });
  await send();
  expect(tables.messages).toMatchObject([{ language: "en" }]);
});

it("skips a test entry that opted out, joined, said no or is not on the allowed list, and says why", async () => {
  tables.campaign_members = [
    member("m1", { opted_out_at: "2026-12-29" }), member("m2", {}, { status: "joined" }), member("m3", {}, { response: "not_interested" }), member("m4", { email: "x@y.in" }),
  ];
  const { recorded, skipped } = await send();
  expect(recorded).toBe(0);
  expect(skipped.map(({ reason }) => reason).sort()).toEqual(["its email is not in ALLOWED_TEST_EMAILS", "joined already", "opted out", "said no"]);
});

it("never sends a follow-up that was written in advance", async () => {
  await send();
  await send();
  expect(tables.messages).toMatchObject([{ kind: "first" }]);
  expect(JSON.stringify([tables.messages, tables.lead_emails])).not.toContain("Malli");
});

it("sends nothing of a draft, a rejected or an ended campaign", async () => {
  for (const status of ["draft", "rejected"]) {
    tables.campaigns![0]!.status = status;
    await expect(send()).rejects.toThrow("Approve this segment first");
  }
  Object.assign(tables.campaigns![0]!, { status: "sent", ended_at: "2026-12-30" });
  await expect(send()).rejects.toThrow("has ended");
  expect(tables.messages).toEqual([]);
});

it("measures a recorded message, but not a preview or a real business", () => {
  const row = (channel: string, is_test: boolean, status: string) => ({
    status, businesses: { is_test, closed_as: null }, messages: [{ kind: "first", channel, language: "te" as const, sent_at: "2026-12-01T00:00:00Z", message_events: [] }],
  });
  const { total, byLanguage } = resultsOf([row("shared", true, "joined"), row("shared", true, "sent"), row("whatsapp_preview", true, "joined"), row("shared", false, "joined")], Date.parse("2026-12-29"));
  expect(total).toEqual({ sent: 2, opened: 1, joined: 1, ignored: 1, optedOut: 0 });
  expect(byLanguage.te).toEqual(total);
});

/** The campaign tests hold each company inside its member row, so here the copy of the real one stands there from the start. */
const withCopy = () => {
  inbox.value = "me@example.com";
  tables.businesses = [{ id: "b-m2", name: "Real Solar", is_test: false, opted_out_at: null }, { id: "b-m1", name: "Real Solar (test copy)", copy_of: "b-m2", is_test: true }];
  Object.assign(tables.campaigns![0]!, { approved_at: "2026-12-30", approved_by: "asha" });
  tables.lead_emails = [];
};

it("puts the email in our inbox and in the conversation of the copy, and never writes to the real company", async () => {
  withCopy();
  expect(await send()).toEqual({ recorded: 1, queued: 1, prepared: 1, already: 0, skipped: [] });
  expect(nudgeQueue).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(tables.lead_emails)).not.toContain("real@company.in");
  expect(tables.messages).toMatchObject([{ campaign_member_id: "m1", channel: "email" }]);
  expect(tables.lead_emails).toMatchObject([{ business_id: "b-m1", direction: "out", address: "me@example.com", approved_at: "2026-12-30", approved_by: "asha", message_id: expect.any(String) }]);
  expect(statusOf("m2")).toBe("held");
  expect(tables.businesses).toHaveLength(2);
  expect(await send()).toMatchObject({ recorded: 0, queued: 0, already: 1 });
  expect(nudgeQueue).toHaveBeenCalledTimes(1);
});

it("adds the copy of a real company to the segment, but not of one that opted out", async () => {
  withCopy();
  tables.businesses!.push({ id: "b-m3", name: "Gone Solar", is_test: false, opted_out_at: "2026-12-30" });
  tables.campaign_members = [member("m2", { name: "Real Solar", is_test: false, email: "real@company.in" }), member("m3", { name: "Gone Solar", is_test: false, opted_out_at: "2026-12-30" })];
  // The new row has no company inside it in this stand-in, so only the adding is looked at.
  await send().catch(() => undefined);
  expect(tables.campaign_members!.slice(2)).toMatchObject([{ campaign_id: "c1", business_id: "b-m1" }]);
});

it("puts all emails in the queue at once, without waiting for the mail server", async () => {
  withCopy();
  tables.campaign_members!.push(member("m4"));
  expect(await send()).toMatchObject({ recorded: 2, queued: 2, skipped: [] });
  expect(tables.lead_emails).toMatchObject([{ delivery: "queued", sent_by: "app" }, { delivery: "queued", sent_by: "app" }]);
});

it("sends the missing emails of a segment that was marked as sent before there was a test inbox", async () => {
  tables.campaign_members = [member("m2", { name: "Real Solar", is_test: false, email: "real@company.in" })];
  expect(await send()).toMatchObject({ queued: 0, prepared: 1 });
  expect(tables.campaigns![0]).toMatchObject({ status: "sent" });
  withCopy();
  tables.campaign_members.push(member("m1", { name: "Real Solar (test copy)" }));
  expect(await send()).toMatchObject({ queued: 1, prepared: 1 });
});
