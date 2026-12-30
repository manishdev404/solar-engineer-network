import { beforeEach, expect, it, vi } from "vitest";
import { sendFollowUp, writeFollowUp } from "../../../src/modules/campaigns/followUp/followUp";
import type { Tables } from "../../helpers/fakeDb/fakeDb";

const { tables, inbox, emails } = vi.hoisted(() => ({
  tables: {} as Tables, inbox: { value: "me@example.com" as string | null },
  emails: { draftFollowUp: vi.fn(), approveDraft: vi.fn(), sendDraft: vi.fn(), passOn: vi.fn() },
}));
vi.mock("../../../src/modules/emails/service/emails.service", () => emails);
vi.mock("../../../src/modules/campaigns/mailer/mailer", () => ({ testInbox: () => inbox.value }));
vi.mock("../../../src/core/env/env", () => ({ loadEnv: () => ({ UI_URL: "https://app.example" }) }));
vi.mock("../../../src/core/db/db", async () => {
  const { fakeDb, plainAnswers } = await import("../../helpers/fakeDb/fakeDb");
  return { db: () => fakeDb(tables), ...plainAnswers, audit: vi.fn(), DbError: class extends Error {} };
});

const at = (hour: number) => `2026-12-30T0${hour}:00:00Z`;
const member = (id: string, is_test: boolean, status: string) => ({
  id, campaign_id: "c1", token: id, status, response: null,
  businesses: { id: `b-${id}`, name: id, is_test, opted_out_at: null, closed_as: null, business_sources: [] },
});
const email = (id: string, hour: number, more: object = {}) => ({ id, business_id: "b-m1", direction: "out", response: null, sent_at: at(hour), created_at: at(hour), ...more });
const reply = (hour: number, response: string | null) => email(`r${hour}`, hour, { direction: "in", response });
const options = { language: null, note: null };
const text = { subject: "About your question", body: "Thank you for writing back to us." };
const write = (id = "m1") => writeFollowUp("c1", id, options, "asha");
beforeEach(() => {
  vi.clearAllMocks();
  inbox.value = "me@example.com";
  emails.draftFollowUp.mockResolvedValue({ id: "d1" });
  Object.assign(tables, {
    campaigns: [{ id: "c1", status: "sent", ended_at: null, approved_at: at(1) }],
    campaign_members: [member("m1", true, "sent"), member("m2", false, "held")], lead_emails: [email("first", 2)],
  });
});

it("writes nothing before the first email is sent, after the end, or to a real company", async () => {
  tables.campaigns![0]!.status = "approved";
  await expect(write()).rejects.toThrow("Send the first email");
  Object.assign(tables.campaigns![0]!, { status: "sent", ended_at: at(3) });
  await expect(write()).rejects.toThrow("has ended");
  tables.campaigns![0]!.ended_at = null;
  await expect(write("m2")).rejects.toThrow("never contacted");
  expect(emails.draftFollowUp).not.toHaveBeenCalled();
});

it("writes a reminder without a reply, and an answer that fits what the reply means", async () => {
  await write();
  expect(emails.draftFollowUp).toHaveBeenLastCalledWith("b-m1", null, options, "asha");
  for (const meaning of ["interested", "question", "undecided", "unclear"]) {
    tables.lead_emails = [email("first", 2), reply(3, meaning)];
    await write();
    expect(emails.draftFollowUp).toHaveBeenLastCalledWith("b-m1", meaning, options, "asha");
  }
});

it("waits while a reply is not read, or our last email has no answer, and leaves a no alone", async () => {
  tables.lead_emails = [email("first", 2), reply(3, null)];
  await expect(write()).rejects.toThrow("not read their reply");
  tables.lead_emails = [email("first", 2), email("reminder", 3)];
  await expect(write()).rejects.toThrow("no answer yet");
  tables.lead_emails = [email("first", 2), reply(3, "not_interested")];
  await expect(write()).rejects.toThrow("said no");
  expect(emails.draftFollowUp).not.toHaveBeenCalled();
});

it("sends the words that a person has read, and only those", async () => {
  tables.lead_emails!.push(email("d1", 3, { sent_at: null }));
  await sendFollowUp("c1", "m1", { draftId: "d1", ...text }, "asha");
  expect(emails.approveDraft).toHaveBeenCalledWith("b-m1", text, "asha");
  expect(emails.sendDraft).toHaveBeenCalledWith("b-m1", "asha");
  inbox.value = null;
  await sendFollowUp("c1", "m1", { draftId: "d1", ...text }, "asha");
  expect(emails.passOn).toHaveBeenCalledTimes(1);
  expect(emails.sendDraft).toHaveBeenCalledTimes(1);
});

it("does not send a draft when they have replied in the meantime", async () => {
  tables.lead_emails!.push(email("d1", 3, { sent_at: null }), reply(4, "question"));
  await expect(sendFollowUp("c1", "m1", { draftId: "d1", ...text }, "asha")).rejects.toThrow("out of date");
  expect(emails.approveDraft).not.toHaveBeenCalled();
  expect(emails.sendDraft).not.toHaveBeenCalled();
});
