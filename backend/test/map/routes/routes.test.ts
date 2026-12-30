import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { callAi } from "../../../src/core/aiClient/aiClient";
import { errorHandler } from "../../../src/core/errors/errors";
import { mapRoutes } from "../../../src/modules/map/routes/map.routes";
import type { Tables } from "../../helpers/fakeDb/fakeDb";

const tables = vi.hoisted((): Tables => ({}));
vi.mock("../../../src/core/aiClient/aiClient", () => ({ callAi: vi.fn() }));
vi.mock("../../../src/core/db/db", async () => {
  const { fakeDb, plainAnswers } = await import("../../helpers/fakeDb/fakeDb");
  return { db: () => fakeDb(tables), ...plainAnswers, DbError: class extends Error {} };
});

const server = express().use(express.json()).use("/api", mapRoutes).use(errorHandler).listen(0);
let base = "";
beforeAll(() => { base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/map`; });
afterAll(() => { server.close(); });
beforeEach(() => { vi.clearAllMocks(); tables.runs = []; });
const post = async (path: string, body: unknown) => {
  const response = await fetch(`${base}/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json() as Record<string, unknown> };
};
const pune = { state: "Maharashtra", district: "Pune", pincode: null };

it("passes on that the map is not ready, and saves nothing for a search", async () => {
  vi.mocked(callAi).mockResolvedValue({ ready: false });
  expect(await post("search", pune)).toEqual({ status: 200, body: { ready: false } });
  expect(tables.runs).toEqual([]);
});

it("refuses a state without a map, a missing district and a wrong PIN code", async () => {
  for (const wrong of [{ ...pune, state: "Kerala" }, { ...pune, district: "" }, { ...pune, pincode: "4110" }]) {
    expect((await post("search", wrong)).status, JSON.stringify(wrong)).toBe(400);
  }
  expect((await post("save", { ...pune, placeIds: [] })).status).toBe(400);
  expect(callAi).not.toHaveBeenCalled();
});

it("starts one run for the chosen companies, and keeps only the choice with it", async () => {
  const { status, body } = await post("save", { ...pune, placeIds: ["a", "b"], firms: [{ name: "Invented" }] });
  expect(status).toBe(201);
  const chosen = { ...pune, placeIds: ["a", "b"] };
  expect(tables.runs).toMatchObject([{ id: body.runId, goal: "Save 2 solar companies from the map, Pune, Maharashtra", plan: { mapPlaces: chosen } }]);
  expect(tables.runs?.[0]?.plan).toEqual({ mapPlaces: chosen });
  expect(callAi).toHaveBeenCalledWith("/map/save", { runId: body.runId, ...chosen });
});
