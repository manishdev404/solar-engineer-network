import { beforeEach, expect, it, vi } from "vitest";
import { hideMessage, memberOf, readChat, writeChat } from "../../../src/modules/chat/service/chat.service";
import type { Tables } from "../../helpers/fakeDb/fakeDb";

const tables = vi.hoisted((): Tables => ({}));
vi.mock("../../../src/core/db/db", async () => {
  const { fakeDb, plainAnswers } = await import("../../helpers/fakeDb/fakeDb");
  return { db: () => fakeDb(tables), ...plainAnswers, audit: vi.fn(), DbError: class extends Error {} };
});

const token = "6f1c1f0e-8a43-4a52-9d6b-0b6f3f1d2c3a";
const asha = { display_name: "Asha", district: "Warangal", opted_out_at: null, full_name: "Asha Rao", phone: "9000000001" };
beforeEach(() => {
  Object.assign(tables, {
    members: [{ id: "p1", chat_token: token }],
    chat_messages: [
      { id: 1, member_id: "p1", body: "hi", created_at: "2026-12-29", members: asha }, { id: 2, member_id: null, staff_id: "s1", body: "welcome", created_at: "2026-12-29", members: null },
      { id: 3, member_id: "p2", body: "bye", created_at: "2026-12-29", members: { ...asha, opted_out_at: "2026-12-29" } },
    ],
  });
});

it("shows the room oldest first with display names only, without people who left", async () => {
  const seen = await readChat(await memberOf(token));
  expect(seen).toMatchObject([{ id: 1, author: "Asha", district: "Warangal", mine: true, team: false }, { id: 2, author: "Test ABC team", mine: false, team: true }]);
  expect(JSON.stringify(seen)).not.toMatch(/Asha Rao|9000000001|p1|s1/);
});

it("opens only for a member who has not left", async () => {
  await expect(memberOf("nonsense")).rejects.toThrow("not valid");
  tables.members![0]!.opted_out_at = "2026-12-29";
  await expect(memberOf(token)).rejects.toThrow("not valid");
});

it("lets the team hide a message, and stops a member who writes too fast", async () => {
  await hideMessage(1, "s1");
  expect((await readChat({ staffId: "s1" })).map((one) => one.id)).toEqual([2]);
  for (let i = 0; i < 10; i++) await writeChat({ memberId: "p1" }, "again");
  await expect(writeChat({ memberId: "p1" }, "again")).rejects.toThrow("wait a minute");
  await writeChat({ staffId: "s1" }, "calm down");
});
