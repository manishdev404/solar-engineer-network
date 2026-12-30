import { expect, it } from "vitest";
import { answerRoom } from "../../../src/core/tokenLimit/tokenLimit";

it("reserves only what a small account allows, and everything on a large one", () => {
  expect(answerRoom(undefined, 16_000, 6000)).toBe(16_000);
  expect(answerRoom(250_000, 16_000, 6000)).toBe(16_000);
  expect(answerRoom(8000, 16_000, 6000)).toBe(4000);
  expect(answerRoom(8000, 16_000, 15_000)).toBe(3000);
  expect(answerRoom(8000, 16_000, 60_000)).toBe(1500);
});
