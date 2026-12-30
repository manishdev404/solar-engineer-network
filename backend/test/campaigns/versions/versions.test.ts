import { beforeEach, expect, it, vi } from "vitest";
import { chooseVersion, editVersion, regenerate, writeRest } from "../../../src/modules/campaigns/versions/versions.service";
import type { Tables } from "../../helpers/fakeDb/fakeDb";

const { tables, callAi } = vi.hoisted(() => ({ tables: {} as Tables, callAi: vi.fn() }));
vi.mock("../../../src/core/aiClient/aiClient", () => ({ callAi }));
vi.mock("../../../src/core/db/db", async () => {
  const { fakeDb, plainAnswers } = await import("../../helpers/fakeDb/fakeDb");
  return { db: () => fakeDb(tables), ...plainAnswers, audit: vi.fn(), DbError: class extends Error {} };
});

const text = { angle: "Steady work", subject: "Join our network", body: "We are building a network of solar engineers in your district and would like you in it." };
const rest = (["en", "te"] as const).map((language) => ({ language, kind: "first" as const, subject: "Join our network", body: text.body }));
beforeEach(() => {
  callAi.mockReset();
  Object.assign(tables, {
    runs: [{ id: "r1", goal: "Find installers" }], joining_kit: [{ items: [{ name: "Bag", price: 100 }], delivery: 0 }],
    campaigns: [{ id: "c1", run_id: "r1", status: "draft", segment_name: "Small", segment_reason: "r", offer_reason: "o", rewards: [{ kind: "joining_kit", amount: 100 }], language: "te", version_id: null }],
    campaign_versions: [{ id: "v1", campaign_id: "c1", number: 1, ...text, prompt: null, written_by: "ai" }],
    campaign_templates: [],
  });
});

it("adds a new version for a prompt and keeps the old one, and chooses nothing", async () => {
  callAi.mockResolvedValue({ ...text, subject: "Shorter" });
  await regenerate("c1", { versionId: "v1", prompt: "Make it shorter" }, "me");
  expect(tables.campaign_versions).toMatchObject([{ number: 1, subject: text.subject }, { number: 2, subject: "Shorter", prompt: "Make it shorter", written_by: "ai" }]);
  expect(tables.campaigns![0]).toMatchObject({ version_id: null });
  expect(callAi).toHaveBeenCalledWith("/campaigns/version", expect.objectContaining({ base: text, prompt: "Make it shorter", kitItems: ["Bag"] }), expect.any(Number));
});

it("keeps what a person writes as a new version, and refuses a text that breaks a rule", async () => {
  await editVersion("c1", "v1", { ...text, subject: "By hand" }, "me");
  expect(tables.campaign_versions![1]).toMatchObject({ number: 2, subject: "By hand", written_by: "person" });
  await expect(editVersion("c1", "v1", { ...text, body: `${text.body} See https://x.in` }, "me")).rejects.toThrow("Please change the text");
  expect(tables.campaign_versions).toHaveLength(2);
});

it("stops at ten versions, and changes only a draft", async () => {
  tables.campaign_versions = Array.from({ length: 10 }, (_, i) => ({ id: `v${i + 1}`, campaign_id: "c1", number: i + 1, ...text }));
  await expect(regenerate("c1", { versionId: "v1", prompt: "Again" }, "me")).rejects.toThrow("10 versions");
  tables.campaigns![0]!.status = "approved";
  await expect(chooseVersion("c1", "v1", "me")).rejects.toThrow("Only a draft");
  expect(callAi).not.toHaveBeenCalled();
});

it("writes the rest after the choice, and drops the texts of the version before", async () => {
  tables.campaign_templates = [{ campaign_id: "c1", language: "en", kind: "first", body: "old" }];
  callAi.mockResolvedValue({ templates: rest });
  await chooseVersion("c1", "v1", "me");
  expect(tables.campaigns![0]).toMatchObject({ version_id: "v1", angle: "Steady work" });
  expect(tables.campaign_templates).toHaveLength(2);
  expect(JSON.stringify(tables.campaign_templates)).not.toContain('"old"');
});

it("keeps the choice when the AI fails, so that a person can try again", async () => {
  callAi.mockRejectedValueOnce(new Error("The AI service is not reachable"));
  await expect(chooseVersion("c1", "v1", "me")).rejects.toThrow("not reachable");
  expect(tables.campaigns![0]).toMatchObject({ version_id: "v1" });
  expect(tables.campaign_templates).toEqual([]);
  callAi.mockResolvedValue({ templates: rest });
  await writeRest("c1");
  expect(tables.campaign_templates).toHaveLength(2);
});

it("does not save the texts for a version that was changed in the meantime", async () => {
  tables.campaign_versions!.push({ id: "v2", campaign_id: "c1", number: 2, ...text });
  tables.campaigns![0]!.version_id = "v1";
  callAi.mockImplementation(async () => { tables.campaigns![0]!.version_id = "v2"; return { templates: rest }; });
  await writeRest("c1");
  expect(tables.campaign_templates).toEqual([]);
});
