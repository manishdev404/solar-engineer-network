import { beforeEach, expect, it, vi } from "vitest";
import { sendToTestInbox, testInbox } from "../../../src/modules/campaigns/mailer/mailer";
import { resumeQueue, retryEmail, workQueue } from "../../../src/modules/emails/queue/queue";
import type { Tables } from "../../helpers/fakeDb/fakeDb";

const tables = vi.hoisted((): Tables => ({}));
vi.mock("../../../src/modules/campaigns/mailer/mailer", () => ({ sendToTestInbox: vi.fn(), testInbox: vi.fn(() => "us@test.example") }));
vi.mock("../../../src/core/db/db", async () => {
  const { fakeDb, plainAnswers } = await import("../../helpers/fakeDb/fakeDb");
  return { db: () => fakeDb(tables), ...plainAnswers };
});
const mail = vi.mocked(sendToTestInbox);
const email = (id: string, more: object = {}) => ({
  id, business_id: id, direction: "out", subject: `S ${id}`, body: `B ${id}`, message_id: `<${id}@x>`, sent_at: "2026-12-30T05:00:00Z", delivery: "queued", delivery_tries: 0, delivery_error: null,
  businesses: { name: `Company ${id}`, opted_out_at: null }, ...more,
});
const states = () => tables.lead_emails!.map((one) => one.delivery);
beforeEach(() => { mail.mockReset(); vi.spyOn(console, "error").mockImplementation(() => {}); tables.lead_emails = []; });

it("sends everything that waits, at most three at the same time, and each one once", async () => {
  tables.lead_emails = Array.from({ length: 8 }, (_, i) => email(String(i)));
  let [open, most] = [0, 0];
  mail.mockImplementation(async () => { most = Math.max(most, ++open); await new Promise((done) => setTimeout(done, 5)); open--; });
  await Promise.all([workQueue(), workQueue()]);
  await workQueue();
  expect(mail).toHaveBeenCalledTimes(8);
  expect(most).toBe(3);
  expect(new Set(states())).toEqual(new Set(["sent"]));
});

it("puts a follow-up in the thread of the conversation, and a first email in a new one", async () => {
  const said = (id: string, hour: string, subject: string, direction = "out") => email(id, { business_id: "a", direction, subject, delivery: null, sent_at: `2026-12-30T${hour}:00:00Z` });
  tables.lead_emails = [said("first", "03", "Join us"), said("reply", "04", "Re: [TEST: Company a] Join us", "in"), said("later", "06", "Re: Join us", "in"), email("a", { subject: "Re: Join us" })];
  await workQueue();
  expect(mail.mock.calls[0]).toEqual([{ about: "Company a", subject: "Re: Join us", text: "B a", messageId: "<a@x>", thread: ["<first@x>", "<reply@x>"] }]);
  tables.lead_emails.push(email("new", { business_id: "a", subject: "Another campaign", sent_at: "2026-12-30T07:00:00Z" }));
  await workQueue();
  expect(mail.mock.calls[1]![0]).toMatchObject({ subject: "Another campaign", thread: [] });
});

it("tries three times, one turn after the other, and then waits for a person", async () => {
  tables.lead_emails = [email("a")];
  mail.mockRejectedValue(new Error("mail server down"));
  await workQueue();
  expect(mail).toHaveBeenCalledTimes(1);
  expect(tables.lead_emails).toMatchObject([{ delivery: "queued", delivery_tries: 1, delivery_error: expect.any(String) }]);
  await workQueue();
  await workQueue();
  await workQueue();
  expect(mail).toHaveBeenCalledTimes(3);
  expect(states()).toEqual(["failed"]);
  mail.mockResolvedValue(undefined);
  await retryEmail("a");
  await workQueue();
  expect(tables.lead_emails).toMatchObject([{ delivery: "sent", delivery_error: null }]);
  await expect(retryEmail("a")).rejects.toThrow("not waiting for another try");
});

it("sends nothing to somebody who opted out while the email was waiting", async () => {
  tables.lead_emails = [email("a", { businesses: { name: "A", opted_out_at: "2026-12-30" } })];
  await workQueue();
  expect(mail).not.toHaveBeenCalled();
  expect(tables.lead_emails).toMatchObject([{ delivery: "failed", delivery_error: expect.stringContaining("opted out") }]);
});

it("goes on after a stop of the server, and leaves emails from before the queue alone", async () => {
  tables.lead_emails = [email("a", { delivery: "sending" }), email("old", { delivery: null }), email("done", { delivery: "sent" })];
  await resumeQueue();
  await workQueue();
  expect(mail).toHaveBeenCalledTimes(1);
  expect(states()).toEqual(["sent", null, "sent"]);
});

it("leaves the emails alone on a server without email settings", async () => {
  vi.mocked(testInbox).mockReturnValue(null);
  tables.lead_emails = [email("a"), email("b", { delivery: "sending" })];
  await resumeQueue();
  await workQueue();
  expect(mail).not.toHaveBeenCalled();
  expect(tables.lead_emails).toMatchObject([{ delivery: "queued", delivery_tries: 0 }, { delivery: "sending" }]);
  vi.mocked(testInbox).mockReturnValue("us@test.example");
});
