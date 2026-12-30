import { beforeEach, expect, it, vi } from "vitest";
import { backend, BackendError } from "../../../src/core/backendClient/backendClient";
import { callStructured } from "../../../src/core/model/model";
import { segmentsPrompt, versionPrompt } from "../../../src/nodes/campaign/campaign.prompt";
import { campaignNode } from "../../../src/nodes/campaign/campaignNode";
import { fitExtras, repairSegments, roomForExtras, splitByCode } from "../../../src/nodes/campaign/segments/segments";
import { wrongPlaces } from "../../../src/nodes/campaign/versions/versions";
import type { State } from "../../../src/graph/state/state";
import { lead } from "../../helpers/helpers";

vi.mock("../../../src/core/model/model", () => ({ callStructured: vi.fn() }));
vi.mock("../../../src/core/backendClient/backendClient", () => ({
  BackendError: class extends Error { constructor(readonly status: number, readonly code: string, message: string) { super(message); } },
  backend: { addStep: vi.fn(async () => {}), context: vi.fn(), leads: vi.fn(), saveCampaign: vi.fn() },
}));
const api = vi.mocked(backend);
const model = vi.mocked(callStructured);

const many = (count: number, over: (i: number) => object = () => ({})) => Array.from({ length: count }, (_, i) => lead({ id: `b${i + 1}`, rank: i + 1, ...over(i) }));
const segment = (companies: number[], over: object = {}) => ({ name: `S${companies[0]}`, reason: "r", companies, extras: [], offerReason: "o", ...over });
let n = 0;
const LONG = "They can ask other members how they solve a problem on a roof, and tell what has worked for them. ".repeat(4);
const email = (more = "") => ({ angle: `Reason ${++n}`, subject: `Subject ${n}`, body: `We are building network number ${n} of solar engineers in your district. ${LONG}${more}` });
const context = (over: object = {}) => api.context.mockResolvedValue({ costUsd: 0, remainingBudget: 100_000, campaignCount: 0, learnings: [], kit: { items: ["Cap"], cost: 954 }, ...over });
const run = (goal = "Find 4 installers") => campaignNode({ runId: "r", goal } as State);
const saved = () => api.saveCampaign.mock.calls.at(-1)![1];
/** Answers by the kind of question, because the emails of all segments are asked for at the same time. */
const answers = (segments: object[], emails: () => object = () => email()) => model.mockImplementation(async ({ prompt }) =>
  (prompt.name === "segments" ? { segments, learningUsed: null } : emails()) as never);
const asked = (name: string) => model.mock.calls.filter(([{ prompt }]) => prompt.name === name);

beforeEach(() => {
  vi.resetAllMocks();
  api.addStep.mockResolvedValue(undefined);
  api.leads.mockResolvedValue(many(4));
  api.saveCampaign.mockResolvedValue({ ids: ["c"] });
  context();
});

it("puts every company in exactly one segment, whatever the numbers are", () => {
  const leads = many(6);
  const result = repairSegments([segment([1, 2, 99, 0]), segment([2, 3]), segment([77])], leads, 46);
  expect(result.map(({ leads: own }) => own.map(({ id }) => id))).toEqual([["b1", "b2", "b4", "b5", "b6"], ["b3"]]);
  expect(repairSegments([1, 2, 3, 4].map((one) => segment([one])), leads, 46)).toHaveLength(3);
});

it("splits one group by a fact, and in halves when all are alike", () => {
  const whole = (leads: ReturnType<typeof many>) => ({ ...segment([1]), leads });
  expect(splitByCode(whole(many(3, (i) => ({ kind: i === 0 ? "contractor" : "company" })))).map((one) => [one.name, one.leads.length])).toEqual([["Contractors", 1], ["Companies", 2]]);
  expect(splitByCode(whole(many(3))).map(({ leads }) => leads.length)).toEqual([2, 1]);
});

it("keeps the paid extras inside what is left next to the kit", () => {
  expect(roomForExtras(954, 100_000, 4)).toBe(46);
  expect(roomForExtras(954, 3900, 4)).toBe(21);
  expect(fitExtras([{ kind: "training", amount: 30 }, { kind: "referral_bonus", amount: 20 }, { kind: "faster_payment", amount: 500 }, { kind: "training", amount: 1 }], 46))
    .toEqual([{ kind: "training", amount: 0 }, { kind: "faster_payment", amount: 0 }]);
  expect(fitExtras([{ kind: "referral_bonus", amount: 300 }, { kind: "training", amount: 200 }], 400)).toEqual([{ kind: "referral_bonus", amount: 300 }]);
});

it("writes three emails for each of two segments, and two for each of three", async () => {
  answers([segment([1, 2]), segment([3, 4])]);
  await run();
  expect(saved().map((one) => one.versions.length)).toEqual([3, 3]);
  answers([segment([1, 2]), segment([3]), segment([4])]);
  await run();
  expect(saved().map((one) => one.versions.length)).toEqual([2, 2, 2]);
});

it("asks again only for the email that broke a rule or is too short", async () => {
  api.leads.mockResolvedValue(many(1));
  const bad = [{ angle: "Money", subject: "Kit", body: `${LONG} You get a joining kit worth Rs 954.` }, { ...email(), body: "Please join our network of solar engineers." }];
  answers([segment([1])], () => bad.shift() ?? email());
  await run();
  const again = asked("base email").map(([{ prompt }]) => prompt.user).filter((user) => user.includes("had these problems"));
  expect(again).toHaveLength(2);
  expect(again.join()).toMatch(/Rs 954[\s\S]*only 7 words|only 7 words[\s\S]*Rs 954/);
  expect(saved()[0]!.versions).toHaveLength(3);
});

it("gives every email of a segment another reason, and leaves out one that never follows the rules", async () => {
  api.leads.mockResolvedValue(many(1));
  model.mockImplementation(async ({ prompt }) => (prompt.name === "segments" ? { segments: [segment([1])], learningUsed: null }
    : email(prompt.user.includes("leaderboard") ? "See https://x.in" : "")) as never);
  await run();
  expect(new Set(asked("base email").map(([{ prompt }]) => /Topic: (.*)/.exec(prompt.user)![1])).size).toBe(3);
  expect(saved()[0]!.versions).toHaveLength(2);
});

it("lets an email name a district only when the whole group is there", () => {
  const here = lead({ district: "Warangal" }), there = lead({ district: "Hanamkonda" });
  expect(wrongPlaces("Solar work in Warangal", [here, here])).toEqual([]);
  expect(wrongPlaces("Solar work in Warangal", [here, there])).toEqual(["Warangal"]);
  expect(wrongPlaces("Solar work in Warangal", [here, lead({ district: null })])).toEqual(["Warangal"]);
});

it("fails when no email of a segment is usable, and saves nothing", async () => {
  answers([segment([1, 2]), segment([3, 4])], () => email("See https://x.in"));
  await expect(run()).rejects.toThrow("usable email");
  expect(api.saveCampaign).not.toHaveBeenCalled();
});

it("asks once more for one single segment, and then divides by code", async () => {
  answers([segment([1, 2, 3, 4])]);
  await run();
  expect(asked("segments")).toHaveLength(2);
  expect(saved().map(({ businessIds }) => businessIds.length)).toEqual([2, 2]);
});

it("invites only as many of the best as the budget covers, and nobody when it covers none", async () => {
  context({ remainingBudget: 2000 });
  answers([segment([1]), segment([2])]);
  await run();
  expect(saved().flatMap(({ businessIds }) => businessIds)).toEqual(["b1", "b2"]);
  context({ remainingBudget: 900 });
  expect((await run()).stopReason).toContain("budget is used up");
});

it("writes the offer again without paid extras when the database refuses it", async () => {
  context({ kit: { items: ["Cap"], cost: 500 } });
  api.saveCampaign.mockRejectedValueOnce(new BackendError(409, "OVER_TOTAL_BUDGET", "Too much"));
  answers([segment([1, 2], { extras: [{ kind: "training", amount: 100 }, { kind: "faster_payment", amount: 0 }] }), segment([3, 4])]);
  await run();
  expect(saved()[0]!.extras).toEqual([{ kind: "faster_payment", amount: 0 }]);
  api.saveCampaign.mockRejectedValue(new Error("The backend is not reachable"));
  await expect(run()).rejects.toThrow("not reachable");
});

it("leaves out companies that were not chosen, and does nothing twice", async () => {
  api.leads.mockResolvedValue([lead({ id: "x", rank: null })]);
  expect((await run()).stopReason).toContain("No company is left");
  context({ campaignCount: 2 });
  expect(await run()).toEqual({});
  expect(model).not.toHaveBeenCalled();
});

it("never gives a phone number, an email or the price of the kit to the AI", () => {
  const secret = lead({ name: "Asha Solar", phone: "9000000001", email: "a@b.in", address: "1 Main Road" });
  const segments = segmentsPrompt({ goal: "g", leads: [secret], room: 46, kitItems: ["Cap"], learnings: [], problem: null });
  const emails = versionPrompt({ goal: "g", segment: { ...segment([1]), leads: [secret] }, rewards: [{ kind: "joining_kit", amount: 954 }], kitItems: ["Cap"], reason: "r", learnings: [], problems: [] });
  for (const { system, user } of [segments, emails]) expect(system + user).not.toMatch(/9000000001|a@b\.in|Main Road|954/);
});
