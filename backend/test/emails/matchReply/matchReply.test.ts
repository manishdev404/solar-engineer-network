import { expect, it } from "vitest";
import { matchReply } from "../../../src/modules/emails/matchReply/matchReply";

const sent = [
  { business_id: "a", address: "Info@Surya.in", message_id: "<1@x>", sent_at: "2026-12-29T10:00:00Z" },
  { business_id: "b", address: "both@x.in", message_id: null, sent_at: "2026-12-29T10:00:00Z" },
  { business_id: "c", address: "both@x.in", message_id: "<3@x>", sent_at: "2026-12-29T10:00:00Z" },
];
const mail = (from: string, inReplyTo: string | null = null, date = "2026-12-29T11:00:00Z") => ({ from, inReplyTo, date: new Date(date) });

it("finds the lead by the email it answers, even from another address", () =>
  expect(matchReply(mail("owner@gmail.com", "<1@x>"), sent)).toBe("a"));
it("finds the lead by its address, only after we wrote", () => {
  expect(matchReply(mail("info@surya.in"), sent)).toBe("a");
  expect(matchReply(mail("info@surya.in", null, "2026-12-28T11:00:00Z"), sent)).toBeNull();
  expect(matchReply(mail("stranger@y.in"), sent)).toBeNull();
});
it("does not guess when two leads share a mailbox", () => {
  expect(matchReply(mail("both@x.in"), sent)).toBeNull();
  expect(matchReply(mail("both@x.in", "<3@x>"), sent)).toBe("c");
});
it("uses only the header for our own inbox, which all companies share", () => {
  const ours = [{ business_id: "a", address: "", message_id: "<9@x>", sent_at: "2026-12-29T10:00:00Z" }];
  expect(matchReply(mail("me@example.com"), ours)).toBeNull();
  expect(matchReply(mail("me@example.com", "<9@x>"), ours)).toBe("a");
});
it("finds the company by the subject when the mail program does not say what it answers", () => {
  const ours = [
    { business_id: "a", address: "", message_id: "<8@x>", sent_at: "2026-12-29T10:00:00Z", name: "Surya Solar (test copy)" },
    { business_id: "b", address: "", message_id: "<9@x>", sent_at: "2026-12-29T10:00:00Z", name: "Kiran Solar (test copy)" },
  ];
  expect(matchReply({ ...mail("me@example.com"), subject: "Re: [TEST: Kiran Solar (test copy)] Join us" }, ours)).toBe("b");
  expect(matchReply({ ...mail("me@example.com"), subject: "Lunch tomorrow?" }, ours)).toBeNull();
  // The header is surer than the subject.
  expect(matchReply({ ...mail("me@example.com", "<8@x>"), subject: "Re: [TEST: Kiran Solar (test copy)] Join us" }, ours)).toBe("a");
});
