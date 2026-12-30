import type { LearningInput } from "@testabc/shared";
import { beforeEach, expect, it, vi } from "vitest";
import { callAi } from "../../../src/core/aiClient/aiClient";
import { choose, learnNow } from "../../../src/modules/learning/learnNow/learnNow";
import type { Tables } from "../../helpers/fakeDb/fakeDb";

const tables = vi.hoisted((): Tables => ({}));
vi.mock("../../../src/core/aiClient/aiClient", () => ({ callAi: vi.fn() }));
vi.mock("../../../src/core/db/db", async () => {
  const { fakeDb, plainAnswers } = await import("../../helpers/fakeDb/fakeDb");
  return { db: () => fakeDb(tables), ...plainAnswers, audit: vi.fn(), DbError: class extends Error {} };
});

const lesson = (instruction: string, because = "1 of 2 joined") => ({ area: "campaign" as const, instruction, because });
const answer = { summary: "Training works.", lessons: [lesson("Name the training in the first sentence.")], retire: [] };
const member = (status: string) => ({
  status, businesses: { is_test: true }, messages: [{ kind: "first", channel: "shared", language: "en", sent_at: new Date().toISOString(), message_events: [] }],
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(callAi).mockResolvedValue(answer);
  Object.assign(tables, { learning_rounds: [], lessons: [], runs: [], run_steps: [], hand_checks: [], lead_emails: [], campaigns: [] });
});
const share = (...statuses: string[]) => {
  tables.campaigns = [{
    run_id: "r1", created_at: "2026-12-01T00:00:00Z", status: "sent", segment_name: "Small firms", angle: "Grow", rewards: [{ kind: "training", amount: 0 }],
    campaign_templates: [{ language: "en", kind: "first", body: "Hello {{name}}" }], campaign_members: statuses.map(member),
  }];
};

it("asks no AI while nothing happened", async () => {
  expect(await learnNow("me")).toMatchObject({ learned: false });
  expect(callAi).not.toHaveBeenCalled();
});

it("learns after a campaign was shared, and again only when the testers did something new", async () => {
  share("sent", "joined");
  expect(await learnNow("me")).toMatchObject({ learned: true });
  expect(vi.mocked(callAi).mock.calls[0]).toMatchObject(["/lessons", { runId: "r1", campaigns: [{ total: { sent: 2, joined: 1 }, offer: "training" }] }, expect.any(Number)]);
  expect(tables.lessons).toMatchObject([{ area: "campaign", because: "1 of 2 joined", signal: "early signal, small sample" }]);
  expect(await learnNow("me")).toMatchObject({ learned: false });
  share("joined", "joined");
  expect(await learnNow("me")).toMatchObject({ learned: true });
  expect(callAi).toHaveBeenCalledTimes(2);
});

it("learns from failures of ended runs and from corrections, each only once", async () => {
  const past = new Date(Date.now() - 1000).toISOString();
  tables.runs = [{ id: "r1", finished_at: past }];
  tables.run_steps = [{ id: 1, run_id: "r1", node: "scout", status: "failed", summary: "AI answer was not usable (extract, try 1 of 2)", detail: { problem: "phone: expected string" } }];
  tables.hand_checks = [{ is_correct: false, checked_at: past, output_type: "extraction", ai_output: "Pune", correct_value: "Nashik", note: null }];
  await learnNow("system");
  expect(vi.mocked(callAi).mock.calls[0]?.[1]).toMatchObject({ failures: [{ step: "scout", count: 1 }], corrections: [{ aiSaid: "Pune", correct: "Nashik" }] });
  expect(await learnNow("system")).toMatchObject({ learned: false });
});

it("saves nothing when the AI fails, so the next round sees the same news", async () => {
  share("joined");
  vi.mocked(callAi).mockRejectedValueOnce(new Error("busy"));
  await expect(learnNow("me")).rejects.toThrow("busy");
  expect(tables.learning_rounds).toEqual([]);
  expect(await learnNow("me")).toMatchObject({ learned: true });
});

it("runs one round when two are asked for at the same time", async () => {
  share("joined");
  await Promise.all([learnNow("me"), learnNow("system")]);
  expect(callAi).toHaveBeenCalledTimes(1);
});

it("lets code decide which lessons are used", () => {
  const old = (id: string, instruction: string, status: "active" | "off" = "active"): LearningInput["lessons"][number] => ({ id, area: "campaign", instruction, status, before: null, since: null });
  const lessons = [old("1", "Lesson number one is here."), old("2", "Lesson number two is here."), old("3", "Lesson number three is here."), old("4", "Lesson number four is here."), old("5", "Use a warmer greeting.", "off")];
  const wanted = [lesson("Use a warmer greeting!"), lesson("Raise the budget for every segment."), lesson("Put the joining kit first."), lesson("Write shorter sentences in Telugu.")];
  const { add, retire, refused } = choose({ summary: "", lessons: wanted, retire: [{ id: "1", reason: "0 joined" }, { id: "5", reason: "x" }, { id: "made up", reason: "x" }] }, lessons);
  expect(retire.map(({ id }) => id)).toEqual(["1"]);
  expect(add.map(({ instruction }) => instruction)).toEqual(["Put the joining kit first."]);
  expect(refused.map(({ reason }) => reason)).toEqual(["we had this lesson already", "it is about something that only code or a person decides", "this prompt has 4 lessons already"]);
});
