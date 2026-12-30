import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { errorHandler } from "../../../src/core/errors/errors";
import { datasetRoutes } from "../../../src/modules/datasets/routes/datasets.routes";
import { internalRoutes } from "../../../src/modules/internal/routes/internal.routes";

const files = new Map<string, Buffer>();
vi.mock("../../../src/core/env/env", () => ({ loadEnv: () => ({ UI_URL: "http://ui.example" }) }));
vi.mock("../../../src/core/db/db", () => ({
  DbError: class extends Error {},
  db: () => ({ storage: { from: () => ({
    upload: async (path: string, body: Buffer) => { files.set(path, body); return { error: null }; },
    createSignedUrl: async (path: string) => ({ data: files.has(path) ? { signedUrl: "https://store.example/x" } : null }),
    download: async (path: string) => ({ data: files.has(path) ? new Blob([new Uint8Array(files.get(path)!)]) : null }),
  }) } }),
}));

const app = express().use(express.json({ limit: "1mb" })).use("/api", datasetRoutes).use("/internal", internalRoutes).use(errorHandler);
const server = app.listen(0);
let base = "";
beforeAll(() => { base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
afterAll(() => { server.close(); });
const send = (body: Buffer) => fetch(`${base}/api/dataset-files?filename=list.pdf`,
  { method: "POST", headers: { "content-type": "application/octet-stream" }, body: new Uint8Array(body) });

it("takes a file larger than the JSON limit, and gives the same bytes to the AI service", async () => {
  const file = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(2 * 1024 * 1024, 7)]);
  const response = await send(file);
  expect(response.status).toBe(201);
  const { url, kind } = await response.json() as { url: string; kind: string };
  expect(kind).toBe("pdf");
  const path = new URL(url).pathname;
  expect(await (await fetch(`${base}/api${path}`)).json()).toEqual({ url: "https://store.example/x" });
  expect(Buffer.from(await (await fetch(`${base}/internal${path}`)).arrayBuffer()).equals(file)).toBe(true);
});

it("refuses a file over 15 MB and a path that leaves the folder", async () => {
  expect((await send(Buffer.alloc(16 * 1024 * 1024, 1))).status).toBe(413);
  const id = "11111111-1111-4111-8111-111111111111";
  expect((await fetch(`${base}/internal/dataset-files/${id}/..%2F..%2Fsecret`)).status).toBe(400);
});
