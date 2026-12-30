import { ZodError, z } from "zod";
import { describe, expect, it } from "vitest";
import { DbError } from "../../../src/core/db/db";
import { describeError } from "../../../src/core/errors/errors";
import { countResults } from "../../../src/modules/campaigns/metrics/metrics";

describe("describeError", () => {
  it("says that a migration was not run", () =>
    expect(describeError(new DbError("column businesses.metadata does not exist", "42703"))).toMatchObject({ status: 503, body: { code: "DATABASE_NOT_READY" } }));
  it("explains a database rule", () =>
    expect(describeError(new DbError("OVER_TOTAL_BUDGET: Rs 1", "P0001"))).toMatchObject({ status: 409, body: { code: "OVER_TOTAL_BUDGET" } }));
  it("hides everything else", () =>
    expect(JSON.stringify(describeError(new DbError("relation secret_table missing", "42P01")))).not.toContain("secret_table"));
  it("names the wrong field", () => {
    const error = z.object({ goal: z.string() }).safeParse({}).error as ZodError;
    expect(describeError(error)).toMatchObject({ status: 400, body: { fields: { goal: expect.any(String) } } });
  });
});

it("counts ignored only after 24 hours, and a join as an open", () => {
  const now = Date.parse("2026-01-03T00:00:00Z");
  const base = { language: "te" as const, events: [], status: "sent" };
  const { total, byLanguage } = countResults([
    { ...base, sentAt: "2026-01-01T00:00:00Z" },
    { ...base, sentAt: "2026-01-02T12:00:00Z" },
    { ...base, sentAt: "2026-01-01T00:00:00Z", status: "joined" },
    { ...base, sentAt: null },
  ], now);
  expect(total).toEqual({ sent: 3, opened: 1, joined: 1, ignored: 1, optedOut: 0 });
  expect(byLanguage.te).toEqual(total);
});

it("counts a company as ignored at once when a person says so, but not when it opened the link", () => {
  const now = Date.parse("2026-01-01T01:00:00Z");
  const base = { language: "en" as const, sentAt: "2026-01-01T00:00:00Z" };
  const { total } = countResults([{ ...base, status: "ignored", events: ["ignored"] }, { ...base, status: "opened", events: ["ignored", "opened"] }], now);
  expect(total).toMatchObject({ sent: 2, opened: 1, ignored: 1 });
});
