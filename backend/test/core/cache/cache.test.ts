import type { AddressInfo } from "node:net";
import { createClient } from "@supabase/supabase-js";
import express from "express";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { answerCache } from "../../../src/core/cache/answerCache/answerCache";
import { followChanges } from "../../../src/core/cache/tableChanges/tableChanges";

const asked: string[] = [];
let during: (() => Promise<unknown>) | null = null;
let status = 200;
/** The real Supabase client, with a stand-in for the internet. */
const db = createClient("http://db.example", "key", { auth: { persistSession: false }, global: { fetch: followChanges(async (input, init) => {
  asked.push(`${init?.method ?? "GET"} ${new URL(String(input)).pathname.replace("/rest/v1/", "")}`);
  const run = during; during = null; await run?.();
  return new Response(JSON.stringify([{ id: asked.length }]), { status, headers: { "content-type": "application/json" } });
}) } });

let clock = 0;
const app = express().use(answerCache(() => clock));
app.get("/leads", async (_req, res) => { res.json((await db.from("businesses").select("id, business_sources(id, data_sources!inner(name))")).data); });
app.get("/testers", async (_req, res) => { res.json((await db.from("members").select("id")).data); });
app.get("/numbers", async (_req, res) => { res.json((await db.from("dataset_numbers").select("*")).data); });
app.get("/file", async (_req, res) => { await db.from("runs").select("id"); await db.storage.from("b").createSignedUrl("x", 5); res.json({ link: asked.length }); });
app.get("/broken", async (_req, res) => { await db.from("runs").select("id"); res.status(500).json({ code: "INTERNAL" }); });
const server = app.listen(0);
afterAll(() => { server.close(); });
/** How many questions to the database it took. */
const cost = async (path: string) => {
  const before = asked.length;
  await (await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`)).text();
  return asked.length - before;
};
beforeEach(async () => { status = 200; await db.rpc("merge_businesses", {}); });

it("asks the database once, until a table of the answer changes", async () => {
  expect([await cost("/leads"), await cost("/leads"), await cost("/leads")]).toEqual([1, 0, 0]);
  await db.from("businesses").update({ name: "x" }).eq("id", 1);
  expect([await cost("/leads"), await cost("/leads")]).toEqual([1, 0]);
  await db.from("run_steps").insert({ node: "x" });
  expect(await cost("/leads")).toBe(0);
});

it("knows the tables inside a question, and every filter is its own answer", async () => {
  await cost("/leads");
  await db.from("data_sources").insert({ name: "x" });
  expect(await cost("/leads")).toBe(1);
  expect([await cost("/leads?state=Telangana"), await cost("/leads?state=Telangana")]).toEqual([1, 0]);
});

it("forgets everything after a database function or a delete, but not after a function that only reads", async () => {
  await cost("/testers");
  await db.rpc("find_duplicates", {});
  expect(await cost("/testers")).toBe(0);
  await db.rpc("merge_businesses", {});
  expect(await cost("/testers")).toBe(1);
  await db.from("campaigns").delete().eq("id", 1);
  expect(await cost("/testers")).toBe(1);
});

it("asks again for a view when any table has changed", async () => {
  expect([await cost("/numbers"), await cost("/numbers")]).toEqual([1, 0]);
  await db.from("contracts").insert({ id: 1 });
  expect(await cost("/numbers")).toBe(1);
});

it("does not keep an answer when something changed while it was read, or when a change ended with an error", async () => {
  during = async () => db.from("businesses").update({ name: "y" }).eq("id", 1);
  expect(await cost("/leads")).toBe(2);
  expect(await cost("/leads")).toBe(1);
  status = 500;
  await db.from("businesses").insert({ name: "z" });
  status = 200;
  expect(await cost("/leads")).toBe(1);
});

it("never keeps an error, a link to a file, or anything for more than 5 minutes", async () => {
  expect([await cost("/broken"), await cost("/broken")]).toEqual([1, 1]);
  expect([await cost("/file"), await cost("/file")]).toEqual([2, 2]);
  await cost("/leads");
  clock += 5 * 60_000;
  expect(await cost("/leads")).toBe(1);
});
