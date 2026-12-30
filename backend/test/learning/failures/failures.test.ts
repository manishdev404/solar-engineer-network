import { expect, it } from "vitest";
import { groupFailures } from "../../../src/modules/learning/failures/failures";

const step = (summary: string, detail: Record<string, unknown> = {}, status = "failed", node = "scout") => ({ node, status, summary, detail });

it("counts the same problem of different companies once", () => {
  expect(groupFailures([
    step('Could not save "Surya Solar"', { error: "pincode: must have 6 digits" }), step('Could not save "Ravi Power 24"', { error: "pincode: must have 6 digits" }),
    step("Dropped 3 records because their text is not on the page: Asha Solar", {}, "skipped"),
    step("The campaign drafts had 2 problems (try 1 of 2)", { problems: ["Small firms: needs exactly one first message in te, found 0"] }, "failed", "campaign"),
  ])).toEqual([
    { step: "scout", problem: "Could not save …: pincode: must have # digits", count: 2 },
    { step: "scout", problem: "Dropped records because their text is not on the page", count: 1 },
    { step: "campaign", problem: "The campaign drafts had # problems (try # of #): Small firms: needs exactly one first message in te, found #", count: 1 },
  ]);
});

it("leaves out what no prompt can heal, and what is no failure", () => {
  expect(groupFailures([
    step("Could not check Surya Solar", { error: "the AI provider replied 500: busy" }), step("The AI service stopped"),
    step("Could not read TGREDCO: http_503"), step("NVIDIA did not answer, so Groq is asked", {}, "skipped"), step("This run already has campaign drafts", {}, "skipped"),
  ])).toEqual([]);
});
