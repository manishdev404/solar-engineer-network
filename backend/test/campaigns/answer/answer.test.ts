import { beforeEach, expect, it, vi } from "vitest";
import { noteReply, recordAnswer } from "../../../src/modules/campaigns/answer/answer";
import type { Tables } from "../../helpers/fakeDb/fakeDb";

const { tables, callAi } = vi.hoisted(() => ({ tables: {} as Tables, callAi: vi.fn() }));
vi.mock("../../../src/core/aiClient/aiClient", () => ({ callAi }));
vi.mock("../../../src/core/db/db", async () => {
  const { fakeDb, plainAnswers } = await import("../../helpers/fakeDb/fakeDb");
  return { db: () => fakeDb(tables), ...plainAnswers, audit: vi.fn(), DbError: class extends Error {} };
});
beforeEach(() => {
  callAi.mockReset();
  Object.assign(tables, {
    campaign_members: [{ id: "m1", campaign_id: "c1", business_id: "b1", status: "sent" }], businesses: [{ id: "b1", opted_out_at: null }], members: [],
    messages: [{ id: "g1", campaign_member_id: "m1", sent_at: "2026-12-30" }], message_events: [],
  });
});
const answer = (value: Parameters<typeof recordAnswer>[2]) => recordAnswer("c1", "m1", value, "me");

it("lets the AI read a pasted answer", async () => {
  callAi.mockResolvedValue({ response: "interested", level: "high", quote: "Yes", wantsNoMore: false, language: "en", english: null });
  expect(await answer({ text: "Yes, tell me more" })).toEqual({ response: "interested" });
  expect(tables.campaign_members![0]).toMatchObject({ status: "sent", response: "interested", response_text: "Yes, tell me more" });
});

it("opts out on STOP without an AI", async () => {
  expect(await answer({ text: "STOP" })).toEqual({ response: "stop" });
  expect(callAi).not.toHaveBeenCalled();
  expect(tables.businesses![0]!.opted_out_at).toEqual(expect.any(String));
  expect(tables.campaign_members![0]).toMatchObject({ status: "opted_out" });
  expect(tables.message_events).toMatchObject([{ event: "opted_out" }]);
});

it("opts out as well when the AI understands that they want no more messages", async () => {
  callAi.mockResolvedValue({ response: "not_interested", level: "high", quote: null, wantsNoMore: true, language: "hi", english: "Do not write again" });
  await answer({ text: "Dobara mat likhna" });
  expect(tables.campaign_members![0]).toMatchObject({ status: "opted_out" });
});

it("records an ignored message, but not after the link was opened", async () => {
  await answer({ answer: "no_answer" });
  expect(tables.campaign_members![0]).toMatchObject({ status: "ignored" });
  tables.campaign_members![0]!.status = "opened";
  await expect(answer({ answer: "no_answer" })).rejects.toThrow("did react");
});

it("takes no answer from somebody who got no message or has joined", async () => {
  for (const status of ["pending", "held", "joined", "opted_out"]) {
    tables.campaign_members![0]!.status = status;
    await expect(answer({ answer: "interested" })).rejects.toThrow("Only a company that got the message");
  }
});

it("counts an emailed reply for the running campaign, and an opt-out as well", async () => {
  Object.assign(tables.campaign_members![0]!, { campaigns: { status: "sent", ended_at: null, approved_at: "2026-12-30" } });
  await noteReply("b1", "Yes please", { response: "interested", wantsNoMore: false });
  expect(tables.campaign_members![0]).toMatchObject({ status: "sent", response: "interested", response_text: "Yes please" });
  await noteReply("b1", "STOP", { response: "not_interested", wantsNoMore: true });
  expect(tables.campaign_members![0]).toMatchObject({ status: "opted_out", response: "not_interested" });
});

it("changes nothing when the campaign has ended", async () => {
  Object.assign(tables.campaign_members![0]!, { campaigns: { status: "sent", ended_at: "2026-12-30", approved_at: "2026-12-30" } });
  await noteReply("b1", "Yes please", { response: "interested", wantsNoMore: false });
  expect(tables.campaign_members![0]).not.toHaveProperty("response");
});
