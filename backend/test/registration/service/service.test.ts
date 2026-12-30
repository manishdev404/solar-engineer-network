import { registrationFormSchema } from "@testabc/shared";
import { beforeEach, expect, it, vi } from "vitest";
import { openRegistration, register } from "../../../src/modules/registration/service/registration.service";
import type { Tables } from "../../helpers/fakeDb/fakeDb";

const { tables, rpc } = vi.hoisted(() => ({ tables: {} as Tables, rpc: vi.fn() }));
vi.mock("../../../src/core/db/db", async () => {
  const { fakeDb, plainAnswers } = await import("../../helpers/fakeDb/fakeDb");
  return { db: () => ({ ...fakeDb(tables), rpc }), ...plainAnswers, audit: vi.fn(), DbError: class extends Error {} };
});

const { draftWelcome } = vi.hoisted(() => ({ draftWelcome: vi.fn() }));
vi.mock("../../../src/modules/emails/service/emails.service", () => ({ draftWelcome }));

const token = "6f1c1f0e-8a43-4a52-9d6b-0b6f3f1d2c3a";
const form = registrationFormSchema.parse({
  companyName: "Surya Solar", kind: "contractor", fullName: "Asha Rao", displayName: "Asha", phone: "+91 90000 00001", email: "A@X.in", website: "surya.in", gstin: "",
  address: "1 Main Road", state: "Telangana", district: "Warangal", pincode: "506002", services: ["Rooftop"], engineers: 12, years: null, areas: "Warangal", projects: "about 40", capacity: "", certificates: null, shirtSize: "L", language: "en", consent: true,
});
beforeEach(() => {
  // A welcome email that fails must not undo a registration.
  draftWelcome.mockReset().mockRejectedValue(new Error("no email"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  rpc.mockReset().mockResolvedValue("p1");
  Object.assign(tables, {
    registrations: [{ token, business_id: "b1", language: "te", registered_at: null }],
    businesses: [{ id: "b1", name: "Surya", kind: "unknown", phone: "9000000000", email: "a@x.in", services: [], is_test: true, opted_out_at: null, merged_into: null, latest_score: 80,
      metadata: "Contact person: Ravi\nClass: A" }],
    members: [{ id: "p1", business_id: "b1", referral_code: "abc", chat_token: "chat1", district: "Warangal", phone: "9000000001", point_events: [{ points: 70 }] }],
    leaderboard: [],
  });
});

it("opens with what we know, but never our score", async () => {
  const page = await openRegistration(token);
  expect(page).toMatchObject({ language: "te", registered: false, standing: null, company: { companyName: "Surya", phone: "9000000000", fullName: "Ravi" } });
  expect(JSON.stringify(page)).not.toContain("80");
  tables.registrations![0]!.registered_at = "2026-12-29";
  expect(await openRegistration(token)).toMatchObject({ registered: true, company: null, standing: { chatToken: "chat1", points: 70 } });
});

it("cleans what the company sent, puts it above the old facts, and gives the chat link back", async () => {
  expect((await register(token, form)).standing).toMatchObject({ chatToken: "chat1" });
  expect(draftWelcome).toHaveBeenCalledWith("b1", "en", "system");
  const [name, sent] = rpc.mock.calls[0]!;
  expect(name).toBe("register_partner");
  expect(sent).toMatchObject({ p_token: token, p_company: { phone: "9000000001", email: "a@x.in", website: "https://surya.in/", gstin: null }, p_member: { display_name: "Asha" } });
  expect(sent.p_company.metadata).toMatch(/^Confirmed by the company: \d{4}-\d\d-\d\d\nContact person: Asha Rao\nEngineers and technicians: 12\nAreas served: Warangal\nProjects completed: about 40\nT-shirt size: L\nClass: A$/);
});

it("refuses a wrong link, a real business, somebody who opted out and wrong numbers", async () => {
  await expect(openRegistration("nonsense")).rejects.toThrow("not valid");
  await expect(register(token, { ...form, phone: "12345678901234" })).rejects.toThrow("10-digit");
  await expect(register(token, { ...form, gstin: "123" })).rejects.toThrow("GSTIN");
  Object.assign(tables.businesses![0]!, { is_test: false });
  await expect(register(token, form)).rejects.toThrow("only to testers");
  Object.assign(tables.businesses![0]!, { is_test: true, opted_out_at: "2026-12-29" });
  await expect(register(token, form)).rejects.toThrow("opted out");
  expect(rpc).not.toHaveBeenCalled();
});

it("says in plain words that a GSTIN is taken", async () => {
  const { DbError } = await import("../../../src/core/db/db");
  rpc.mockImplementation(() => { throw new DbError('duplicate key value violates unique constraint "businesses_gstin_live"', "23505"); });
  await expect(register(token, form)).rejects.toThrow("Another company already has this GSTIN");
});
