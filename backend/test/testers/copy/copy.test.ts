import { beforeEach, expect, it, vi } from "vitest";
import { copyOf, makeTestCopy } from "../../../src/modules/testers/copy/copy";
import type { Tables } from "../../helpers/fakeDb/fakeDb";

const tables = vi.hoisted((): Tables => ({}));
vi.mock("../../../src/core/db/db", async () => {
  const { fakeDb, plainAnswers } = await import("../../helpers/fakeDb/fakeDb");
  return { db: () => fakeDb(tables), ...plainAnswers };
});
const real = {
  id: "r1", name: "Surya Solar", kind: "company", phone: "9000000001", email: "info@surya.in", website: "https://surya.in", address: "1 Main Road", gstin: "36ABCDE1234F1Z5",
  district: "Warangal", state: "Telangana", pincode: "506001", services: ["EPC"], language: "te", metadata: "Other phone: 9000000002", is_test: false, opted_out_at: null,
};
beforeEach(() => { tables.businesses = [{ ...real }]; });

it("stands in for the company without any way to reach it", async () => {
  const copy = await makeTestCopy("r1", "me@example.com");
  expect(copy.name).toBe("Surya Solar (test copy)");
  const row = tables.businesses!.find((one) => one.id === copy.id)!;
  expect(row).toMatchObject({ is_test: true, copy_of: "r1", email: "me@example.com", district: "Warangal", language: "te" });
  expect(JSON.stringify(row)).not.toMatch(/900000000|surya\.in|Main Road|36ABCDE/);
  expect(tables.businesses![0]).toEqual(real);
});

it("makes one copy, however often it is asked", async () => {
  const [first, second] = [await makeTestCopy("r1", "me@example.com"), await makeTestCopy("r1", "me@example.com")];
  expect(second.id).toBe(first.id);
  expect(tables.businesses).toHaveLength(2);
  expect((await copyOf("r1"))?.id).toBe(first.id);
});

it("makes no copy of a company that opted out, or of a test entry", async () => {
  tables.businesses![0]!.opted_out_at = "2026-12-30";
  await expect(makeTestCopy("r1", "me@example.com")).rejects.toThrow("opted out");
  Object.assign(tables.businesses![0]!, { opted_out_at: null, is_test: true });
  await expect(makeTestCopy("r1", "me@example.com")).rejects.toThrow("not found");
});
