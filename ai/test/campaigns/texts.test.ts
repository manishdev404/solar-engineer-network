import { templateProblems } from "@testabc/shared";
import { beforeEach, expect, it, vi } from "vitest";
import { writeRest } from "../../src/campaigns/rest/writeRest";
import { writeVersion } from "../../src/campaigns/version/writeVersion";
import { callStructured } from "../../src/core/model/model";
import { translationProblem } from "../../src/emails/translateEmail/translateEmail";
import { translate } from "../../src/tools/sarvam/sarvam";

vi.mock("../../src/core/model/model", () => ({ callStructured: vi.fn(), setSpent: vi.fn() }));
vi.mock("../../src/tools/sarvam/sarvam", () => ({ sarvamReady: () => true, translate: vi.fn() }));
const model = vi.mocked(callStructured);
beforeEach(() => { vi.resetAllMocks(); vi.spyOn(console, "log").mockImplementation(() => {}); });

const base = { angle: "Training", subject: "Training for your team", body: "We are building a network of solar engineers, and you get training worth Rs 40 when you join." };
const brief = {
  runId: null, goal: "g", segmentName: "S", segmentReason: "r", offerReason: "o", base, kitItems: ["Cap"],
  rewards: [{ kind: "joining_kit" as const, amount: 954 }, { kind: "training" as const, amount: 40 }],
};

it("writes a version again as a person asks, and takes out a greeting and a sign-off", async () => {
  model.mockResolvedValue({ ...base, body: `Hello Asha,\n\n${base.body}\n\nRegards,\nThe team` });
  expect(await writeVersion({ ...brief, prompt: "Make it warmer" })).toEqual(base);
  const { user } = model.mock.calls[0]![0].prompt;
  expect(user).toContain("Make it warmer");
  expect(user).not.toContain("954");
});

it("does not follow a wish that breaks a rule, and says why", async () => {
  model.mockResolvedValue({ ...base, body: `${base.body} The kit is worth Rs 954.` });
  await expect(writeVersion({ ...brief, prompt: "Say what the kit costs" })).rejects.toThrow("Rs 954");
  expect(model).toHaveBeenCalledTimes(3);
});

it("writes only the first message, and keeps the chosen email as it is", async () => {
  vi.mocked(translate).mockImplementation(async (text) => (text.includes("40") ? "మా నెట్‌వర్క్‌లో చేరండి, రూ. 40 శిక్షణ" : "మా నెట్‌వర్క్‌లో చేరండి"));
  const templates = await writeRest({ runId: null, base, language: "te" });
  expect(templateProblems(templates, ["en", "te"], [40])).toEqual([]);
  expect(templates.map(({ kind, language }) => `${kind} ${language}`)).toEqual(["first en", "first te"]);
  expect(templates[0]).toMatchObject({ language: "en", kind: "first", subject: base.subject, body: base.body });
});

it("accepts an amount in a translation only if the English text has it", () => {
  const telugu = { subject: "చేరండి", body: "మా నెట్‌వర్క్‌లో చేరండి, ₹40 శిక్షణ" };
  expect(translationProblem(telugu, "te", base)).toBeNull();
  expect(translationProblem({ ...telugu, body: telugu.body.replace("40", "400") }, "te", base)).toContain("amount");
  expect(translationProblem(telugu, "te", { ...base, body: "No amount here." })).toContain("amount");
});
