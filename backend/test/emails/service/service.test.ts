import { EMAIL_FOOTER, EMAIL_FOOTERS } from "@testabc/shared";
import { beforeEach, expect, it, vi } from "vitest";
import { callAi } from "../../../src/core/aiClient/aiClient";
import { nudgeQueue } from "../../../src/modules/emails/queue/queue";
import { approveDraft, draftFollowUp, draftRegistration, draftWelcome, passOn, recordReply, saveDraft, sendDraft, writeNext } from "../../../src/modules/emails/service/emails.service";

type Row = Record<string, unknown>;
const store = vi.hoisted(() => ({ lead: {} as Record<string, unknown>, copy: null as Record<string, unknown> | null, invite: null as Record<string, unknown> | null, emails: [] as Record<string, unknown>[], contracts: [] as Record<string, unknown>[] }));
vi.mock("../../../src/core/env/env", () => ({ loadEnv: () => ({ UI_URL: "http://localhost:3000", MAIL_FROM: "Test ABC <team@x.in>" }) }));
vi.mock("../../../src/core/aiClient/aiClient", () => ({ callAi: vi.fn() }));
vi.mock("../../../src/modules/emails/queue/queue", () => ({ nudgeQueue: vi.fn(), QUEUED: { delivery: "queued" } }));
vi.mock("../../../src/modules/emails/inbox/inbox", () => ({ findReplies: vi.fn() }));
const COPY_LINK = "http://localhost:3000/register/11111111-8a43-4a52-9d6b-0b6f3f1d2c3a";
const LINK = "http://localhost:3000/register/6f1c1f0e-8a43-4a52-9d6b-0b6f3f1d2c3a";
vi.mock("../../../src/modules/registration/link/link", () => ({ registrationLink: async (id: string) => (id === "copy" ? COPY_LINK : LINK), registeredAt: async () => store.lead.registered ?? null }));
vi.mock("../../../src/modules/kit/service/kit.service", () => ({ giveKit: async () => store.lead.gifts ?? null }));
vi.mock("../../../src/modules/campaigns/mailer/mailer", () => ({
  checkMailerReady: () => "me@x.in", testInbox: () => "me@x.in", isAllowedTester: (email: string) => email === "me@x.in", newMessageId: () => `<new${store.emails.length}@x>`,
}));
vi.mock("../../../src/modules/campaigns/invites/invites", () => ({ openInvite: async () => store.invite }));
vi.mock("../../../src/modules/campaigns/answer/answer", () => ({ noteReply: vi.fn() }));
vi.mock("../../../src/modules/testers/copy/copy", () => ({ makeTestCopy: async () => store.copy }));
/** A tiny table store: enough of the query builder for this service. */
vi.mock("../../../src/core/db/db", () => {
  class DbError extends Error { constructor(message: string, readonly code?: string) { super(message); } }
  const from = (table: string) => {
    let change: Row | null = null;
    let remove = false;
    const tests: ((row: Row) => boolean)[] = [];
    const run = () => {
      const rows = (table === "businesses" ? [store.lead, ...(store.copy ? [store.copy] : [])] : table === "contracts" ? store.contracts : table === "members" ? (store.lead.member ? [store.lead.member as Row] : []) : store.emails).filter((row) => tests.every((test) => test(row)));
      if (remove) store.emails = store.emails.filter((row) => !rows.includes(row));
      if (change) for (const row of rows) Object.assign(row, change);
      return rows;
    };
    const query = {
      select: () => query, order: () => query, limit: () => query,
      eq: (key: string, value: unknown) => { tests.push((row) => row[key] === value); return query; },
      is: (key: string, value: unknown) => { tests.push((row) => (row[key] ?? null) === value); return query; },
      lte: (key: string, value: string) => { tests.push((row) => String(row[key]) <= value); return query; },
      delete: () => { remove = true; return query; },
      update: (row: Row) => { change = row; return query; },
      insert: (row: Row) => {
        if (row.message_id && store.emails.some((email) => email.message_id === row.message_id)) throw new DbError("duplicate", "23505");
        const added = { id: `e${store.emails.length}`, sent_at: null, ...row };
        store.emails.push(added);
        return { select: () => ({ single: async () => added }) };
      },
      maybeSingle: async () => run()[0] ?? null,
      then: (done: (rows: Row[]) => void) => done(run()),
    };
    return query;
  };
  return { DbError, audit: vi.fn(), db: () => ({ from }), maybe: async (query: unknown) => query, must: async (query: unknown) => query };
});

const text = { subject: "Join our network", body: "Hello, if you are interested, please reply to this email." };
const lead = {
  id: "1", name: "Surya Solar", kind: "company", phone: "9000000001", email: "info@surya.in", address: "x", district: "Pune", state: "Maharashtra", pincode: "411045",
  services: ["EPC"], metadata: "Cont. Person: Asha\nOther phone: 040-2374900", latest_verdict: "strong", is_test: false, emailed_at: null, closed_as: null, opted_out_at: null,
  responded_at: null, needs_review: false, email_step: null,
};
const tester = { ...lead, is_test: true, email: "me@x.in", latest_verdict: null };
const reply = (body: string, messageId: string | null = "<r1@y>", date = new Date()) => ({ from: "info@surya.in", subject: "Re: [TEST: Surya Solar] Join us", text: body, messageId, date });
beforeEach(() => { vi.clearAllMocks(); store.lead = { ...lead }; store.copy = null; store.invite = null; store.emails = []; store.contracts = []; });

it("drafts from the lead's details without contact data, and adds the opt-out line", async () => {
  store.lead.emailed_at = "2026-12-29";
  vi.mocked(callAi).mockResolvedValue({ ...text, english: null });
  const draft = await writeNext("1", null, "me");
  expect(draft.body).toContain(EMAIL_FOOTER);
  const sent = JSON.stringify(vi.mocked(callAi).mock.calls[0]);
  expect(sent).toContain("Asha");
  expect(sent).not.toMatch(/9000000001|2374900|info@surya/);
});

it("writes to the test copy of a real business, and leaves the business itself alone", async () => {
  store.copy = { ...tester, id: "copy", name: "Surya Solar (test copy)" };
  await saveDraft("1", text);
  await expect(sendDraft("1", "me")).rejects.toThrow("approve this email first");
  await approveDraft("1", { ...text, body: `${text.body} ${LINK}` }, "asha");
  expect(await sendDraft("1", "me")).toEqual({ leadId: "copy" });
  expect(nudgeQueue).toHaveBeenCalledTimes(1);
  // The link opens the page of the copy, not the one of the real company.
  expect(store.emails).toMatchObject([
    { business_id: "1", sent_at: null, body: expect.stringContaining(LINK) },
    { business_id: "copy", sent_at: expect.any(String), address: "me@x.in", approved_by: "asha", delivery: "queued", body: expect.stringContaining(COPY_LINK) },
  ]);
  expect(store.lead.emailed_at).toBeNull();
  await expect(sendDraft("1", "me")).rejects.toThrow("conversation already");
  expect(nudgeQueue).toHaveBeenCalledTimes(1);
});

it("answers a yes to a campaign email with the link of that campaign, once", async () => {
  store.lead = { ...tester, emailed_at: "2026-12-29" };
  store.invite = { id: "m1", token: "22222222-8a43-4a52-9d6b-0b6f3f1d2c3a", business_id: "1" };
  store.emails = [{ id: "c", business_id: "1", direction: "out", subject: "Join us", sent_at: "2026-12-29", body: `Join: ${LINK}`, language: "en" },
    { id: "f", business_id: "1", direction: "out", subject: "Join us", sent_at: "2026-12-29", body: `Again: ${LINK}`, language: "en" }];
  vi.mocked(callAi).mockImplementation(async (path) => (path === "/emails/read"
    ? { response: "interested", level: "high", quote: "Yes", wantsNoMore: false, language: "en", english: null } : { ...text, english: null }));
  await recordReply("1", reply("Yes, we want to join", "<y1@y>"), "inbox");
  const drafts = () => store.emails.filter((email) => !email.sent_at);
  expect(drafts()).toMatchObject([{ body: expect.stringContaining("/register/22222222") }]);
  await approveDraft("1", { subject: String(drafts()[0]!.subject), body: String(drafts()[0]!.body) }, "asha");
  await sendDraft("1", "me");
  await recordReply("1", reply("Yes, yes", "<y2@y>"), "inbox");
  expect(drafts()).toEqual([]);
});

it("writes a follow-up from the conversation and its meaning, with the link of the campaign that the AI never sees", async () => {
  store.lead = { ...tester, emailed_at: "2026-12-29" };
  store.emails = [{ id: "c", business_id: "1", direction: "out", subject: "Join us", sent_at: "2026-12-29", body: `Join: ${LINK}`, language: "en" }, { id: "q", business_id: "1", direction: "in", subject: "Re: Join us", sent_at: "2026-12-30", body: "Is there a fee?", response: "question" }];
  store.invite = { id: "m1", token: "22222222-8a43-4a52-9d6b-0b6f3f1d2c3a", business_id: "1" };
  vi.mocked(callAi).mockResolvedValue({ subject: "About the fee", body: "Joining is free for you.", english: null });
  const draft = await draftFollowUp("1", "question", { language: null, note: null }, "me");
  expect(draft).toMatchObject({ sent_at: null, approved_at: null, subject: "Re: Join us", body: expect.stringMatching(/^Joining is free for you\.[\s\S]*\/register\/22222222[\s\S]*STOP/) });
  const [path, context] = vi.mocked(callAi).mock.calls[0]!;
  expect([path, context]).toMatchObject(["/emails/draft", { purpose: "follow_up", reply: "question", thread: [{ from: "us" }, { from: "them", body: "Is there a fee?" }] }]);
  expect(JSON.stringify(context)).not.toContain("/register/");
});

it("needs a person to approve the words, and again after every change", async () => {
  await saveDraft("1", text);
  expect(store.lead.email_step).toBe("to_check");
  await approveDraft("1", text, "asha");
  expect(store.emails).toMatchObject([{ approved_by: "asha", approved_at: expect.any(String), sent_at: null }]);
  expect(store.lead.email_step).toBe("approved");
  await saveDraft("1", { ...text, subject: "Other words" });
  expect(store.emails).toMatchObject([{ approved_by: null, approved_at: null }]);
  expect(store.lead.email_step).toBe("to_check");
});

it("accepts only an allowed tester, and puts an approved email in the queue once", async () => {
  store.lead = { ...tester };
  await saveDraft("1", text);
  await expect(sendDraft("1", "me")).rejects.toThrow("approve this email first");
  await approveDraft("1", text, "me");
  await sendDraft("1", "me");
  expect(store.emails).toMatchObject([{ delivery: "queued", sent_at: expect.any(String), message_id: expect.any(String), body: expect.stringContaining("STOP") }]);
  expect(nudgeQueue).toHaveBeenCalledTimes(1);
  await expect(sendDraft("1", "me")).rejects.toThrow("approve this email first");
  store.lead = { ...tester, email: "other@x.in" };
  await expect(sendDraft("1", "me")).rejects.toThrow("ALLOWED_TEST_EMAILS");
});

it("refuses a lead that is unscored, to be reviewed, closed or opted out", async () => {
  for (const change of [{ latest_verdict: null }, { needs_review: true }, { closed_as: "declined" }, { opted_out_at: "2026-12-29" }, { email: null }]) {
    store.lead = { ...lead, ...change };
    await expect(saveDraft("1", text)).rejects.toThrow();
  }
});

it("stores a reply once, and shows what it says", async () => {
  store.lead.emailed_at = "2026-12-29";
  vi.mocked(callAi).mockResolvedValue({ response: "question", level: "high", quote: "tell us more" });
  expect(await recordReply("1", reply("Yes, tell us more\n> old"), "inbox")).toBe(true);
  expect(await recordReply("1", reply("Yes, tell us more"), "inbox")).toBe(false);
  expect(store.lead).toMatchObject({ response: "question", response_level: "high", closed_as: null });
  expect(callAi).toHaveBeenCalledWith("/emails/read", { text: "Yes, tell us more" }, expect.any(Number));
});

it("opts out on STOP without the AI, and keeps a reply the AI could not read", async () => {
  store.lead.emailed_at = "2026-12-29";
  vi.mocked(callAi).mockRejectedValue(new Error("limit"));
  await recordReply("1", reply("We will see", "<r0@y>", new Date(Date.now() - 1000)), "inbox");
  expect(store.emails[0]).toMatchObject({ body: "We will see" });
  expect(store.lead).toMatchObject({ response: null, responded_at: expect.any(String), opted_out_at: null });
  await recordReply("1", reply("STOP"), "inbox");
  expect(store.lead).toMatchObject({ response: "not_interested", opted_out_at: expect.any(String) });
  expect(callAi).toHaveBeenCalledTimes(1);
});

it("writes in the chosen language with the person's note and the contracts, and keeps the English text for the check", async () => {
  store.contracts = [{ business_id: "1", work: "5 kW rooftop plant", authority: "MSEDCL", given_text: "May 2026", value: "Rs 3 lakh" }];
  vi.mocked(callAi).mockResolvedValue({ subject: "మా నెట్‌వర్క్‌లో చేరండి", body: "నమస్కారం, ఆసక్తి ఉంటే దయచేసి ఈ ఇమెయిల్‌కు సమాధానం ఇవ్వండి.", english: "Join our network\n\nPlease reply." });
  const draft = await draftFollowUp("1", null, { language: "te", note: "Training in January" }, "me");
  expect(vi.mocked(callAi).mock.calls[0]?.[1]).toMatchObject({ language: "te", note: "Training in January", contracts: [{ work: "5 kW rooftop plant", authority: "MSEDCL", given: "May 2026" }] });
  expect(draft).toMatchObject({ language: "te", english: expect.stringContaining("Join our network"), note: "Training in January" });
  expect(draft.body).toContain(EMAIL_FOOTERS.te);
  // A person who takes the footer out by mistake gets the one of the same language back.
  await approveDraft("1", { subject: "మా నెట్‌వర్క్", body: `నమస్కారం, దయచేసి సమాధానం ఇవ్వండి. ${LINK}` }, "asha");
  expect(store.emails).toMatchObject([{ language: "te", english: expect.stringContaining("Join our network"), body: expect.stringContaining(EMAIL_FOOTERS.te) }]);
  expect(store.emails[0]?.body).not.toContain(EMAIL_FOOTER);
});

it("keeps what a reply in another language says in English, and takes its stop as an opt-out", async () => {
  store.lead.emailed_at = "2026-12-29";
  vi.mocked(callAi).mockResolvedValueOnce({ response: "interested", level: "high", quote: "అవును", language: "te-IN", english: "Yes, we want to join." });
  await recordReply("1", reply("అవును, మేము చేరాలనుకుంటున్నాము", "<t1@y>", new Date(Date.now() - 1000)), "inbox");
  expect(store.emails[0]).toMatchObject({ language: "te-IN", english: "Yes, we want to join.", response: "interested" });
  expect(store.lead.opted_out_at).toBeNull();
  vi.mocked(callAi).mockResolvedValueOnce({ response: "unclear", level: null, quote: null, language: "te-IN", english: "Please don't send me emails." });
  await recordReply("1", reply("దయచేసి నాకు ఇమెయిల్‌లు పంపవద్దు", "<t2@y>"), "inbox");
  expect(store.lead).toMatchObject({ response: "not_interested", opted_out_at: expect.any(String) });
});

it("opts out when the AI finds a request for no more messages, but not for a plain no", async () => {
  store.lead.emailed_at = "2026-12-29";
  const no = { response: "not_interested", level: "high", quote: "ledu", language: "te-IN", english: "Not interested." };
  vi.mocked(callAi).mockResolvedValueOnce({ ...no, wantsNoMore: false }).mockResolvedValueOnce({ ...no, wantsNoMore: true });
  await recordReply("1", reply("Maaku interest ledu", "<n1@y>", new Date(Date.now() - 1000)), "inbox");
  expect(store.lead.opted_out_at).toBeNull();
  await recordReply("1", reply("Emails pampakandi", "<n2@y>"), "inbox");
  expect(store.lead.opted_out_at).toEqual(expect.any(String));
});

it("writes the registration email after a clear yes, once, and does not make a partner of it", async () => {
  store.lead = { ...tester, emailed_at: "2026-12-29" };
  store.emails = [{ id: "old", business_id: "1", direction: "out", subject: "Join us", language: "hi", sent_at: "2026-12-29", body: "x" }];
  await saveDraft("1", text);
  vi.mocked(callAi).mockImplementation(async (path) => (path === "/emails/read" ? { response: "interested", level: "high", quote: "Yes" }
    : { subject: "पंजीकरण", body: "आपके उत्तर के लिए धन्यवाद।", english: "Registration\n\nThank you for your answer." }));
  await recordReply("1", reply("Yes, when is the training?"), "inbox");
  expect(store.lead).toMatchObject({ closed_as: null, email_step: "to_check" });
  const drafts = store.emails.filter((email) => !email.sent_at);
  expect(drafts).toMatchObject([{ language: "hi", approved_at: null, body: expect.stringContaining(LINK), english: expect.stringContaining(LINK) }]);
  expect(drafts[0]?.body).toContain(EMAIL_FOOTERS.hi);
  expect(drafts[0]?.body).toMatch(/^आपके उत्तर के लिए धन्यवाद।\n\n/);
  // The message comes from their answer, and the AI never gets the private link.
  expect(vi.mocked(callAi).mock.calls[1]).toEqual(["/emails/draft", expect.objectContaining({ purpose: "register", language: "hi" }), expect.any(Number)]);
  expect(JSON.stringify(vi.mocked(callAi).mock.calls)).toContain("when is the training?");
  expect(JSON.stringify(vi.mocked(callAi).mock.calls)).not.toContain(LINK);
  drafts[0]!.sent_at = "2026-12-29";
  await recordReply("1", reply("Yes!", "<r2@y>"), "inbox");
  expect(store.emails.filter((email) => !email.sent_at)).toEqual([]);
  expect(nudgeQueue).not.toHaveBeenCalled();
});

it("leaves a weak yes, and one that also asks for no more emails, to a person", async () => {
  store.lead = { ...tester, emailed_at: "2026-12-29" };
  vi.mocked(callAi).mockResolvedValueOnce({ response: "interested", level: "low", quote: "maybe" });
  await recordReply("1", reply("maybe", "<w1@y>", new Date(Date.now() - 1000)), "inbox");
  expect(store.emails.filter((email) => !email.sent_at)).toEqual([]);
  vi.mocked(callAi).mockResolvedValueOnce({ response: "interested", level: "high", quote: "ok", wantsNoMore: true });
  await recordReply("1", reply("ok but no emails", "<w2@y>"), "inbox");
  expect(store.lead).toMatchObject({ closed_as: null, opted_out_at: expect.any(String) });
});

it("keeps the registration link in the email, and writes it only for a company that has not registered", async () => {
  store.lead = { ...tester };
  // The AI is not there: the fixed message goes with the link.
  vi.mocked(callAi).mockRejectedValue(new Error("limit"));
  const draft = await draftRegistration("1", { language: "en", note: null }, "me");
  expect(draft.body).toMatch(/^Dear Surya Solar,\n\nThank you for your interest/);
  await expect(approveDraft("1", { subject: draft.subject, body: "The link is gone from this text." }, "me")).rejects.toThrow("registration link");
  await approveDraft("1", { subject: draft.subject, body: `Hello, register here: ${LINK}` }, "me");
  store.lead.registered = "2026-12-29";
  await expect(draftRegistration("1", { language: "en", note: null }, "me")).rejects.toThrow("already registered");
});

it("lets a person pass on an approved email to an allowed tester only, and sends nothing itself", async () => {
  store.lead = { ...tester };
  await saveDraft("1", text);
  await expect(passOn("1", "me")).rejects.toThrow("approve this email first");
  await approveDraft("1", text, "me");
  store.lead.email = "other@x.in";
  await expect(passOn("1", "me")).rejects.toThrow("ALLOWED_TEST_EMAILS");
  store.lead = { ...tester, is_test: false, latest_verdict: "strong" };
  await expect(passOn("1", "me")).rejects.toThrow("real business");
  store.lead = { ...tester };
  expect((await passOn("1", "me")).text).toContain(text.body);
  expect(store.emails).toMatchObject([{ sent_by: "person", sent_at: expect.any(String) }]);
  expect(store.lead).toMatchObject({ emailed_at: expect.any(String), email_step: null });
  expect(nudgeQueue).not.toHaveBeenCalled();
});

it("thanks a registered company and names its gifts but no price, and promises nothing when there is no kit", async () => {
  store.lead = { ...tester, closed_as: "success" };
  await expect(draftWelcome("1", null, "me")).rejects.toThrow("not registered yet");
  Object.assign(store.lead, { member: { id: "p1", business_id: "1", chat_token: "chat1" }, gifts: ["T-shirt", "Bag"] });
  const draft = await draftWelcome("1", "te", "me");
  expect(draft.body).toContain("- T-shirt\n- Bag");
  expect(draft.body).toContain("http://localhost:3000/chat/chat1");
  expect(draft.english).toContain("Thank you for joining");
  expect(`${draft.body}${draft.english}`).not.toMatch(/₹|\bRs\b|price|cost/i);
  expect(draft).toMatchObject({ language: "te", approved_at: null, sent_at: null });
  store.lead.gifts = null;
  expect((await draftWelcome("1", "en", "me")).body).not.toMatch(/kit/i);
  expect(store.emails).toHaveLength(1);
});

const firstSent = () => {
  store.lead = { ...tester, emailed_at: "2026-12-29" };
  store.emails = [{ id: "first", business_id: "1", direction: "out", subject: "Join us", language: "en", sent_at: "2026-12-29", created_at: "2026-12-29", body: "Join us" }];
};
const reads = (response: string) => vi.mocked(callAi).mockImplementation(async (path) => (path === "/emails/read"
  ? { response, level: "high", quote: "x", wantsNoMore: false, language: "en", english: null } : { subject: `About ${response}`, body: `This answers what they said: ${response}.`, english: null }));
const openDrafts = () => store.emails.filter((email) => !email.sent_at);

it("writes a waiting reminder again when a reply comes, so that it fits what they said", async () => {
  for (const response of ["question", "undecided", "unclear", "interested"]) {
    firstSent();
    reads("reminder");
    await writeNext("1", null, "me");
    const old = openDrafts()[0]!;
    await approveDraft("1", { subject: String(old.subject), body: String(old.body) }, "asha");
    reads(response);
    await recordReply("1", reply("Their words", `<${response}@y>`), "inbox");
    expect(openDrafts()).toMatchObject([{ subject: "Re: Join us", body: expect.stringContaining(`said: ${response}`), approved_at: null }]);
    // The words of the old one, still open in a browser, must not come back.
    await expect(approveDraft("1", { subject: String(old.subject), body: String(old.body) }, "asha", "id of the old one")).rejects.toThrow("out of date");
    await expect(sendDraft("1", "me")).rejects.toThrow("approve this email first");
  }
  expect(nudgeQueue).not.toHaveBeenCalled();
});

it("takes a waiting reminder away after a no, and does not send one that a reply made old", async () => {
  firstSent();
  reads("reminder");
  await writeNext("1", null, "me");
  reads("not_interested");
  await recordReply("1", reply("No thanks", "<no@y>"), "inbox");
  expect(openDrafts()).toEqual([]);
  await expect(writeNext("1", null, "me")).rejects.toThrow("No follow-up");

  firstSent();
  store.emails.push({ id: "d", business_id: "1", direction: "out", sent_at: null, approved_at: "2026-12-30", created_at: "2026-12-30T08:00:00Z", subject: "s", body: "b" },
    { id: "r", business_id: "1", direction: "in", subject: "Re: Join us", sent_at: "2026-12-30", created_at: "2026-12-30T09:00:00Z", response: "question", body: "?" });
  await expect(sendDraft("1", "me")).rejects.toThrow("out of date");
  await expect(passOn("1", "me")).rejects.toThrow("out of date");
});

it("writes no follow-up before the first email, and only one reminder", async () => {
  store.lead = { ...tester };
  await expect(writeNext("1", null, "me")).rejects.toThrow("No follow-up");
  firstSent();
  store.emails.push({ id: "second", business_id: "1", direction: "out", subject: "Re: Join us", sent_at: "2026-12-30", created_at: "2026-12-30", body: "Reminder" });
  await expect(writeNext("1", null, "me")).rejects.toThrow("No follow-up");
  expect(callAi).not.toHaveBeenCalled();
});
