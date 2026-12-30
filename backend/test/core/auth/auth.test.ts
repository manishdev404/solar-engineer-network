import type { Request, Response } from "express";
import { afterEach, expect, it, vi } from "vitest";
import { requireStaff } from "../../../src/core/auth/auth";

const { getUser } = vi.hoisted(() => ({ getUser: vi.fn() }));
vi.mock("../../../src/core/db/db", () => ({ db: () => ({ auth: { getUser } }) }));
afterEach(() => { vi.useRealTimers(); });

const enter = async (token: string) => {
  const req = { header: () => `Bearer ${token}` } as unknown as Request;
  const next = vi.fn();
  const res = { status: vi.fn(() => ({ json: vi.fn() })) };
  await requireStaff(req, res as unknown as Response, next);
  return next.mock.calls.length > 0 ? req.userId : res.status.mock.calls[0];
};

it("asks about a good login once a minute, and about a bad one every time", async () => {
  vi.useFakeTimers();
  getUser.mockImplementation(async (token: string) => ({ data: { user: token === "good" ? { id: "u1" } : null } }));
  expect([await enter("good"), await enter("good")]).toEqual(["u1", "u1"]);
  expect(getUser).toHaveBeenCalledTimes(1);
  expect([await enter("bad"), await enter("bad")]).toEqual([[401], [401]]);
  expect(getUser).toHaveBeenCalledTimes(3);
  getUser.mockResolvedValue({ data: { user: null } });
  vi.advanceTimersByTime(60_001);
  expect(await enter("good")).toEqual([401]);
});
