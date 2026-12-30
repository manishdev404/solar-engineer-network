import { beforeEach, expect, it, vi } from "vitest";
import { standingOf } from "../../../src/modules/joining/standing/standing";
import type { Tables } from "../../helpers/fakeDb/fakeDb";

const tables = vi.hoisted((): Tables => ({}));
vi.mock("../../../src/core/db/db", async () => {
  const { fakeDb, plainAnswers } = await import("../../helpers/fakeDb/fakeDb");
  return { db: () => fakeDb(tables), ...plainAnswers, audit: vi.fn(), DbError: class extends Error {} };
});

beforeEach(() => {
  Object.assign(tables, {
    members: [{ id: "p1", campaign_member_id: "m1", referral_code: "abc", chat_token: "chat1", district: "Warangal", full_name: "Asha Rao", phone: "9000000001", point_events: [{ points: 50 }, { points: 20 }] }],
    leaderboard: [{ district: "Warangal", points: 170 }, { district: "Warangal", points: 70 }, { district: "Pune", points: 500 }],
  });
});

it("shows a member their points, place and next level, and no private data", async () => {
  const answer = await standingOf("campaign_member_id", "m1");
  expect(answer).toEqual({ referralCode: "abc", district: "Warangal", points: 70, position: 2, benefit: "Member", next: { label: "Silver member", missing: 50 }, chatToken: "chat1" });
  expect(JSON.stringify(answer)).not.toMatch(/9000000001|Asha Rao/);
});

it("shows nothing about points to somebody who has not joined", async () =>
  expect(await standingOf("campaign_member_id", "m2")).toBeNull());
