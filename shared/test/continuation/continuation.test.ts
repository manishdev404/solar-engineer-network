import { expect, it } from "vitest";
import { type Continuation, continuationText, failedAt, isPartial, partialReason, readFailure, wasPartial } from "../../src/index";

it("names the first failed step and what is left, and can be read back", () => {
  const error = failedAt([{ step: 5, reason: "3 companies could not be checked" }, { step: 3, reason: "2 companies could not be looked up" }]);
  expect(error).toBe("Failed at step 3 (Look on the map): 2 companies could not be looked up. Also at step 5 (Check and score): 3 companies could not be checked");
  expect(readFailure(error)).toMatchObject({ step: 3, reason: expect.stringContaining("2 companies") });
  expect(readFailure("The AI service stopped")).toBeNull();
  expect(readFailure(null)).toBeNull();
});

it("says what is done and what the button will do", () => {
  const failed = (over: object): Continuation => ({ step: 3, saved: 57, reason: "no internet", restart: null, ...over });
  expect(continuationText(failed({}))).toBe("Steps 1-2 done, 57 companies saved. Failed at step 3: no internet");
  expect(continuationText(failed({ step: 2, saved: 1 }))).toBe("Step 1 done, 1 company saved. Failed at step 2: no internet");
  expect(continuationText(failed({ step: 1, saved: 0 }))).toBe("Failed at step 1: no internet");
  expect(continuationText(failed({ step: null, saved: 0 }))).toBe("no internet");
  expect(continuationText(failed({ restart: "The prompt has changed" })))
    .toBe("Steps 1-2 done, 57 companies saved. Failed at step 3: no internet. The prompt has changed, so it starts again at step 1 and uses AI credit again.");
});

const LIMIT = "7 companies could not be looked up, because the web could not be searched: The AI provider's limit for today is used up: the AI provider replied 429: "
  + '{"error":{"message":"Rate limit","code":"x"}}';

it("knows a run that went to its end from one that did not read or save everything", () => {
  expect(isPartial(failedAt([{ step: 4, reason: LIMIT }]))).toBe(true);
  expect(isPartial(failedAt([{ step: 4, reason: "x" }, { step: 2, reason: "1 company of 3 could not be saved" }]))).toBe(false);
  expect([isPartial(null), isPartial("The AI service stopped")]).toEqual([false, false]);
});

it("knows an older run that was saved as failed, but not one that broke", () => {
  const end = [{ step: 3, reason: "2 companies could not be looked up on the map" }, { step: 4, reason: "cost limit. 3 companies left to look up" }, { step: 5, reason: "1 company could not be checked" }];
  expect([wasPartial(failedAt([{ step: 4, reason: LIMIT }])), wasPartial(failedAt(end))]).toEqual([true, true]);
  expect(wasPartial(failedAt([{ step: 3, reason: "The backend replied 500" }]))).toBe(false);
  expect(wasPartial(failedAt([...end, { step: 5, reason: "cost limit. 4 companies left to check" }]))).toBe(false);
  expect(wasPartial(failedAt([{ step: 1, reason: "2 pages could not be looked up" }]))).toBe(false);
});

it("gives the reason without the technical answer", () => {
  expect(partialReason(failedAt([{ step: 4, reason: LIMIT }]))).toBe("7 companies could not be looked up, because the web could not be searched: The AI provider's limit for today is used up");
  expect(partialReason(null)).toBeNull();
});
