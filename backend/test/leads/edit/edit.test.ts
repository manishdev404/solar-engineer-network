import { leadEditSchema } from "@testabc/shared";
import { beforeEach, expect, it, vi } from "vitest";
import { audit } from "../../../src/core/db/db";
import { editLead, editsOf } from "../../../src/modules/leads/edit/edit";
import { rescore } from "../../../src/modules/leads/scoring/scoring";
import type { Tables } from "../../helpers/fakeDb/fakeDb";

const { tables, rpc } = vi.hoisted(() => ({ tables: {} as Tables, rpc: vi.fn() }));
vi.mock("../../../src/core/db/db", async () => {
  const { fakeDb, plainAnswers } = await import("../../helpers/fakeDb/fakeDb");
  return { db: () => ({ ...fakeDb(tables), rpc }), ...plainAnswers, audit: vi.fn(), DbError: class extends Error {} };
});
vi.mock("../../../src/modules/leads/scoring/scoring", () => ({ rescore: vi.fn() }));

const company = {
  id: "b1", name: "Example Energy", name_normalized: "example energy", phone: "9000000001", email: "a@x.in", website: null, gstin: null, address: "x", district: "Hyderabad",
  state: "Telangana", registered_state: null, pincode: "500010", services: [], is_test: false, merged_into: null, latest_verdict: "strong", closed_as: null,
  review_reasons: ["phone conflict", "gstin conflict"], needs_review: true, email_step: null,
};
const edit = (values: object) => editLead("b1", leadEditSchema.parse(values), "asha");
const lead = () => tables.businesses![0]!;
beforeEach(() => {
  vi.clearAllMocks();
  rpc.mockResolvedValue([]);
  Object.assign(tables, { businesses: [{ ...company }], lead_emails: [], duplicate_candidates: [], members: [], audit_log: [] });
});

it("saves a correction, keeps the old value in the log, and works out the score again", async () => {
  await edit({ phone: "+91 90000 00002", website: "example.in", address: "x" });
  expect(lead()).toMatchObject({ phone: "9000000002", website: "https://example.in/", review_reasons: ["gstin conflict"], needs_review: true });
  expect(audit).toHaveBeenCalledWith("asha", "edit_lead", "business", "b1", { before: { phone: "9000000001", website: null }, after: { phone: "9000000002", website: "https://example.in/" } });
  expect(rescore).toHaveBeenCalledWith("b1");
});

it("does nothing when nothing has changed, and empties a field when asked to", async () => {
  await edit({ phone: "9000000001" });
  expect(audit).not.toHaveBeenCalled();
  await edit({ email: "", pincode: "" });
  expect(lead()).toMatchObject({ email: null, pincode: null });
});

it("refuses values that cannot be right, and a merged company", async () => {
  await expect(edit({ phone: "12" })).rejects.toThrow("10-digit");
  await expect(edit({ gstin: "36ABC" })).rejects.toThrow("GSTIN");
  await expect(edit({ pincode: "411045" })).rejects.toThrow("is in Maharashtra, not in Telangana");
  expect(leadEditSchema.safeParse({ email: "nobody" }).success).toBe(false);
  expect(lead()).toEqual(company);
  lead().merged_into = "b9";
  await expect(edit({ phone: "9000000002" })).rejects.toThrow("not found");
});

it("shows a person another company with the same new number, once, and merges nothing", async () => {
  tables.businesses!.push({ ...company, id: "b2", phone: "9000000002", review_reasons: [], needs_review: false });
  rpc.mockResolvedValue([{ business_id: "b2", reason: "same_phone", score: 0.2 }]);
  await edit({ phone: "9000000002" });
  expect(tables.duplicate_candidates).toMatchObject([{ business_a: "b1", business_b: "b2" }]);
  expect(tables.businesses).toMatchObject([{ review_reasons: ["gstin conflict", "same phone, different name"] }, { needs_review: true }]);
  expect(rpc.mock.calls.every(([name]) => name === "find_duplicates")).toBe(true);
});

it("asks for a new approval when the address of a draft changes, and moves a partner on the leaderboard", async () => {
  Object.assign(lead(), { closed_as: "success", email_step: "approved" });
  tables.lead_emails!.push({ id: "e1", business_id: "b1", address: "a@x.in", sent_at: null, approved_at: "2026-12-29", approved_by: "asha" });
  tables.members!.push({ id: "p1", business_id: "b1", district: "Hyderabad" });
  await edit({ email: "New@x.in", district: "Warangal" });
  expect(tables.lead_emails).toMatchObject([{ address: "new@x.in", approved_at: null }]);
  expect(lead().email_step).toBe("to_check");
  expect(tables.members).toMatchObject([{ district: "Warangal" }]);
});

it("tells who gave the newest value of each field", async () => {
  const row = (id: number, action: string, after: object) => ({ id, entity: "business", entity_id: "b1", action, detail: { after }, created_at: `2026-12-${id}` });
  tables.audit_log!.push(row(28, "register", { phone: "1", email: "a" }), row(29, "edit_lead", { phone: "2" }), row(30, "move_lead", {}));
  expect(await editsOf("b1")).toEqual({ phone: { value: "2", by: "staff", at: "2026-12-29" }, email: { value: "a", by: "company", at: "2026-12-28" } });
});
