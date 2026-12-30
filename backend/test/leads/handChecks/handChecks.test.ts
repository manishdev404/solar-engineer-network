import { beforeEach, expect, it, vi } from "vitest";
import { listHandChecks, saveHandCheck } from "../../../src/modules/leads/handChecks/handChecks";
import type { Tables } from "../../helpers/fakeDb/fakeDb";

const tables = vi.hoisted((): Tables => ({}));
vi.mock("../../../src/core/db/db", async () => {
  const { fakeDb, plainAnswers } = await import("../../helpers/fakeDb/fakeDb");
  return { db: () => fakeDb(tables), ...plainAnswers };
});
const check = { businessId: "a" as string | null, outputType: "check" as const, aiOutput: "address: pass", isCorrect: true, correctValue: null as string | null, note: "Google search" };
beforeEach(() => { tables.hand_checks = []; });

it("saves a mark, and shows it again", async () => {
  await saveHandCheck(check);
  await saveHandCheck({ ...check, businessId: "b" });
  await saveHandCheck({ ...check, businessId: null, outputType: "segment" });
  expect(await listHandChecks()).toHaveLength(3);
  expect(await listHandChecks()).toContainEqual({ businessId: "a", outputType: "check", aiOutput: "address: pass", isCorrect: true, correctValue: null, note: "Google search" });
});

it("changes the mark instead of counting the same output twice", async () => {
  await saveHandCheck(check);
  await saveHandCheck({ ...check, isCorrect: false, correctValue: "506001" });
  expect(await listHandChecks()).toMatchObject([{ isCorrect: false, correctValue: "506001" }]);
  await saveHandCheck({ ...check, correctValue: "506001" });
  expect(await listHandChecks()).toMatchObject([{ isCorrect: true, correctValue: null }]);
  expect(tables.hand_checks).toHaveLength(1);
});

it("counts marks that were saved twice before only once, by the newest", async () => {
  const row = (is_correct: boolean, checked_at: string) => ({ business_id: "a", output_type: "check", ai_output: "x", is_correct, correct_value: null, checked_at });
  tables.hand_checks = [row(true, "2026-12-30T01"), row(false, "2026-12-30T02")];
  expect(await listHandChecks()).toMatchObject([{ isCorrect: false }]);
});
