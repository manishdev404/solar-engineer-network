import { describe, expect, it } from "vitest";
import type { z } from "zod";
import {
  checkInputSchema, extractedBusinessSchema, personSchema, segmentDraftSchema,
  planSchema, runStepSchema, sourceRecipeSchema,
} from "../../src";

const empty = {
  name: null, gstin: null, phone: null, email: null, website: null, address: null,
  district: null, state: null, registeredState: null, pincode: null,
};
const business = {
  ...empty, name: "Sun Power", kind: null, services: null, metadata: null, contract: null,
  evidenceText: "1 Sun Power Warangal", sourceUrl: "https://example.org/list",
};

const cases: [string, z.ZodType, object, object][] = [
  ["Plan", planSchema,
    { count: 20, businessTypes: ["installer"], districts: ["Warangal"], state: "Telangana",
      sourceIds: [], searchQueries: ["solar Warangal"], reasoning: "Near the goal." },
    { count: 500 }],
  ["SourceRecipe", sourceRecipeSchema,
    { kind: "html", mode: "table", rowSelector: "table tr", columns: { ...empty, name: 1 },
      headerRows: 1, pagination: null, state: "Telangana", requiredFields: ["name"], notes: "" },
    { requiredFields: ["shoe_size"] }],
  ["ExtractedBusiness", extractedBusinessSchema, business, { sourceUrl: "javascript:alert(1)" }],
  ["CheckInput", checkInputSchema,
    { checkName: "address", result: "pass", detail: "Both say 506001", sourceUrl: "https://example.org" },
    { sourceUrl: null }],
  ["SegmentDraft", segmentDraftSchema,
    { segmentName: "Small firms", segmentReason: "One source each", offerReason: "Assumed need", extras: [{ kind: "training", amount: 0 }],
      businessIds: ["6f1c1f0e-8a43-4a52-9d6b-0b6f3f1d2c3a"], versions: [{ angle: "Training", subject: "Join our network", body: "We would like to have you in our network." }] },
    { extras: [{ kind: "joining_kit", amount: 100 }] }],
  ["Person", personSchema,
    { fullName: "Asha Rao", displayName: "Asha", phone: "9876543210", district: "Warangal", referralCode: null },
    { displayName: "Asha 9876543210" }],
  ["RunStep", runStepSchema,
    { node: "plan", tool: null, status: "ok", summary: "Planned", detail: {}, model: null,
      tokensIn: 0, tokensOut: 0, costUsd: 0, durationMs: null },
    { status: "maybe" }],
];

describe.each(cases)("%s", (_name, schema, valid, wrongPart) => {
  it("accepts a valid example", () => expect(schema.safeParse(valid).error).toBeUndefined());
  it("rejects an invalid example", () =>
    expect(schema.safeParse({ ...valid, ...wrongPart }).success).toBe(false));
});
