import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { renderPage } from "../../../src/tools/browser/browser";
import { guardProxy } from "../../../src/tools/guardProxy/guardProxy";
import { createFetcher } from "../../../src/tools/safeFetch/safeFetch";

/** A server on this machine stands for our private network. */
const hits: string[] = [];
const server = http.createServer((req, res) => { hits.push(req.url ?? ""); res.end("<p>private</p>"); });
let base = "";
beforeAll(async () => {
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); });

it("cannot open a private address or a file", async () => {
  expect(await renderPage(`${base}/direct`) ?? "").not.toContain("private");
  expect(await renderPage("file:///etc/hostname")).toBeNull();
  expect(hits).toEqual([]);
}, 20_000);

it("refuses private addresses, names of this machine and other ports in the proxy", async () => {
  const proxy = new URL(await guardProxy());
  const ask = (path: string) => new Promise<number>((done, fail) => {
    http.get({ host: proxy.hostname, port: proxy.port, path }, (res) => { res.resume(); done(res.statusCode ?? 0); }).on("error", fail);
  });
  expect(await ask(`${base}/a`)).toBe(403);
  expect(await ask("http://127.0.0.1/a")).toBe(403);
  expect(await ask("http://[::1]/a")).toBe(403);
  expect(await ask("http://localhost/a")).toBe(502);
  expect(hits).toEqual([]);
});

const setup = (render: (url: string) => Promise<string | null>, robots = "") => {
  const spy = vi.fn(render);
  const fetcher = createFetcher({ maxPages: 5, sleep: async () => {}, render: spy, get: async (url) => ({
    status: 200, headers: { "content-type": "text/html" }, body: Buffer.from(url.pathname === "/robots.txt" ? robots : "<p>plain</p>"),
  }) });
  return { spy, open: () => fetcher.fetchPage("https://a.example/list", { render: true }) };
};
const bodyOf = async (result: Promise<{ ok: boolean; body?: Buffer }>) => (await result).body?.toString();

it("gives the page after its scripts ran, or the plain page when the browser fails", async () => {
  expect(await bodyOf(setup(async () => "<p>rendered</p>").open())).toBe("<p>rendered</p>");
  expect(await bodyOf(setup(async () => null).open())).toBe("<p>plain</p>");
});

it("never opens the browser for a page that robots.txt forbids, and refuses a login page", async () => {
  const forbidden = setup(async () => "x", "User-agent: *\nDisallow: /");
  expect(await forbidden.open()).toEqual({ ok: false, reason: "robots" });
  expect(forbidden.spy).not.toHaveBeenCalled();
  expect(await setup(async () => '<input type="password">').open()).toEqual({ ok: false, reason: "blocked" });
});
