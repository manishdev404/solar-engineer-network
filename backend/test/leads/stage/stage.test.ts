import type { PGlite } from "@electric-sql/pglite";
import { STAGES } from "@testabc/shared";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import { rescore } from "../../../src/modules/leads/scoring/scoring";
import { moveLead, stageClause } from "../../../src/modules/leads/stage/stage";
import { createTestDb } from "../../database/testDb/testDb";

const store = vi.hoisted(() => ({ row: null as Record<string, unknown> | null, updates: [] as Record<string, unknown>[] }));
vi.mock("../../../src/core/db/db", () => ({
  audit: vi.fn(), maybe: async (query: unknown) => query,
  db: () => ({ from: () => ({
    select: () => ({ eq: () => ({ is: () => ({ maybeSingle: () => store.row }) }) }),
    update: (change: Record<string, unknown>) => ({ eq: () => { store.updates.push(change); return null; } }),
  }) }),
}));

vi.mock("../../../src/modules/leads/scoring/scoring", () => ({ rescore: vi.fn() }));

const ready = {
  phone: "9", email: "a@b.in", address: "x", district: "Pune", state: "Maharashtra", pincode: "411045",
  latest_verdict: "strong", emailed_at: null, closed_as: null, opted_out_at: null,
  responded_at: null, needs_review: false, email_step: null, review_reasons: [],
};
beforeEach(() => { store.row = { ...ready }; store.updates = []; });

it("records that a company joined or said no, from any open step, and opens it again", async () => {
  await moveLead("1", "closed_success", "me");
  expect(store.updates[0]).toMatchObject({ closed_as: "success", closed_at: expect.any(String) });
  store.row = { ...ready, email: null };
  await moveLead("1", "closed_declined", "me");
  expect(store.updates[1]).toMatchObject({ closed_as: "declined" });
  store.row = { ...ready, closed_as: "success" };
  await moveLead("1", "reopen", "me");
  expect(store.updates[2]).toMatchObject({ closed_as: null, closed_at: null });
});

it("moves on once a person has checked the data, and works out the score again", async () => {
  await expect(moveLead("1", "reviewed", "me")).rejects.toThrow("right step");
  store.row = { ...ready, needs_review: true, review_reasons: ["phone conflict"] };
  await moveLead("1", "reviewed", "me");
  expect(store.updates[0]).toMatchObject({ needs_review: false, review_reasons: [] });
  expect(rescore).toHaveBeenCalledWith("1");
});

it("cannot close twice, open an open lead, or touch one that opted out", async () => {
  await expect(moveLead("1", "reopen", "me")).rejects.toThrow("right step");
  store.row = { ...ready, closed_as: "success" };
  await expect(moveLead("1", "closed_declined", "me")).rejects.toThrow("right step");
  store.row = { ...ready, opted_out_at: "2026-12-29" };
  await expect(moveLead("1", "reopen", "me")).rejects.toThrow("opted out");
});

it("has balanced brackets in every filter", () => {
  const text = stageClause(STAGES);
  expect(text.split("(").length).toBe(text.split(")").length);
});

let pg: PGlite;
beforeAll(async () => { pg = await createTestDb(); }, 60_000);
it("keeps the stage when two records are merged", async () => {
  const add = async (name: string, extra = "") => (await pg.query<{ id: string }>(
    `insert into businesses (name, name_normalized${extra && ", emailed_at, closed_as, closed_at"}) values ('${name}', '${name}'${extra}) returning id`)).rows[0]!.id;
  const [keep, drop] = [await add("a"), await add("b", ", now(), 'declined', now()")];
  await pg.query("select merge_businesses($1, $2, 'me')", [keep, drop]);
  const { rows } = await pg.query<Record<string, unknown>>("select emailed_at, closed_as, closed_at from businesses where id = $1", [keep]);
  expect(rows[0]).toMatchObject({ closed_as: "declined", closed_at: expect.any(Date), emailed_at: expect.any(Date) });
});
