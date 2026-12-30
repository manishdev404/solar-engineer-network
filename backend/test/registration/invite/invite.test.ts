import { registrationFormSchema } from "@testabc/shared";
import { beforeEach, expect, it, vi } from "vitest";
import { leave, openRegistration, register } from "../../../src/modules/registration/service/registration.service";
import type { Tables } from "../../helpers/fakeDb/fakeDb";

const { tables, rpc } = vi.hoisted(() => ({ tables: {} as Tables, rpc: vi.fn() }));
vi.mock("../../../src/core/db/db", async () => {
  const { fakeDb, plainAnswers } = await import("../../helpers/fakeDb/fakeDb");
  return { db: () => ({ ...fakeDb(tables), rpc }), ...plainAnswers, audit: vi.fn(), DbError: class extends Error {} };
});
vi.mock("../../../src/modules/emails/service/emails.service", () => ({ draftWelcome: vi.fn(async () => null) }));

const token = "6f1c1f0e-8a43-4a52-9d6b-0b6f3f1d2c3b";
const form = (more: object = {}) => registrationFormSchema.parse({
  companyName: "Asha Rao", kind: "contractor", fullName: "Asha Rao", displayName: "Asha", phone: "9000000001", email: "a@example.com", website: "", gstin: "",
  address: "1 Main Road", state: "Telangana", district: "Warangal", pincode: "506002", services: ["Rooftop"], engineers: null, years: null, areas: "", projects: "", capacity: "", certificates: null, shirtSize: "L", language: "en", consent: true, ...more,
});
beforeEach(() => {
  rpc.mockReset().mockResolvedValue("p1");
  Object.assign(tables, {
    registrations: [], rewards_issued: [], point_events: [], leaderboard: [], message_events: [], messages: [{ id: "g1", campaign_member_id: "m1", sent_at: "2026-12-30" }],
    joining_kit: [{ items: [{ name: "Bag", price: 900 }], delivery: 54 }],
    campaign_members: [{ id: "m1", token, status: "sent", campaign_id: "c1", business_id: "b1",
      campaigns: { status: "sent", angle: "Steady work", rewards: [{ kind: "joining_kit", amount: 954 }, { kind: "training", amount: 20 }, { kind: "referral_bonus", amount: 10 }] } }],
    businesses: [{ id: "b1", name: "Asha", kind: "contractor", language: "te", services: [], is_test: true, opted_out_at: null, merged_into: null, metadata: "" }],
    members: [{ id: "p1", business_id: "b1", referral_code: "abc", referred_by: null, chat_token: "chat1", district: "Warangal", phone: "9000000001", point_events: [] },
      { id: "p2", business_id: "b2", referral_code: "friend", chat_token: "chat2", district: "Warangal", phone: "9000000002", campaign_id: null, point_events: [] }],
  });
});

it("shows the offer without the price of the kit, and counts the first visit only", async () => {
  const page = await openRegistration(token);
  expect(page).toMatchObject({ language: "te", registered: false, offer: { angle: "Steady work", gifts: ["Bag"], extras: [{ kind: "training" }, { kind: "referral_bonus" }] } });
  expect(JSON.stringify(page)).not.toMatch(/954|900/);
  await openRegistration(token);
  expect(tables.registrations).toHaveLength(1);
  expect(tables.message_events).toMatchObject([{ event: "opened" }]);
  expect(tables.campaign_members![0]).toMatchObject({ status: "opened" });
});

it("counts the join for the campaign, gives the paid extras but not the bonus for referring, and thanks who referred", async () => {
  await register(token, form({ referralCode: "FRIEND" }));
  expect(rpc).toHaveBeenCalledWith("register_invited", expect.objectContaining({ p_invite: "m1", p_token: tables.registrations![0]!.token }));
  expect(tables.rewards_issued).toMatchObject([{ member_id: "p1", campaign_id: "c1", kind: "training", amount: 20 }]);
  expect(tables.point_events).toMatchObject([{ member_id: "p2", reason: "referral joined", points: 100 }]);
});

it("refuses a wrong referral code and one's own code, before anything is saved", async () => {
  await expect(register(token, form({ referralCode: "nobody" }))).rejects.toThrow("not found");
  await expect(register(token, form({ referralCode: "abc" }))).rejects.toThrow("yourself");
  expect(rpc).not.toHaveBeenCalled();
});

it("is closed when the campaign is not approved", async () => {
  (tables.campaign_members![0]!.campaigns as { status: string }).status = "draft";
  await expect(openRegistration(token)).rejects.toThrow("not open");
  await expect(register(token, form())).rejects.toThrow("not open");
});

it("ends with an opt-out, for the campaign too", async () => {
  await leave(token);
  expect(tables.campaign_members![0]).toMatchObject({ status: "opted_out" });
  await expect(openRegistration(token)).rejects.toThrow("opted out");
});
