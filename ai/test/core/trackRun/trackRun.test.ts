import { beforeEach, expect, it, vi } from "vitest";
import { backend } from "../../../src/core/backendClient/backendClient";
import { trackRun } from "../../../src/core/trackRun/trackRun";

vi.mock("../../../src/core/backendClient/backendClient", () => ({ backend: { updateRun: vi.fn(), context: vi.fn() } }));
const api = vi.mocked(backend);
const endOf = async (work: () => Promise<string | null>) => { await trackRun("r", work); return api.updateRun.mock.calls.at(-1)?.[1]; };
beforeEach(() => { vi.resetAllMocks(); vi.spyOn(console, "error").mockImplementation(() => {}); api.updateRun.mockResolvedValue(undefined); api.context.mockResolvedValue({ costUsd: 0 } as never); });

it("completes a run that went to its end, and keeps the reason why some companies are left", async () => {
  expect(await endOf(async () => null)).toEqual({ status: "completed" });
  const left = "Failed at step 4 (Websites and web): 7 companies could not be looked up";
  expect(await endOf(async () => left)).toEqual({ status: "completed", error: left });
});

it("fails a run that did not read or save everything, that broke, or that is a goal without a result", async () => {
  const unread = "Failed at step 1 (Read the list): the list was not read to the end";
  expect(await endOf(async () => unread)).toEqual({ status: "failed", error: unread });
  // The same words, but thrown: the run did not go to its end.
  const broke = "Failed at step 4 (Websites and web): broke";
  expect(await endOf(async () => { throw new Error(broke); })).toEqual({ status: "failed", error: broke });
  expect(await endOf(async () => "No business was found")).toEqual({ status: "failed", error: "No business was found" });
});
