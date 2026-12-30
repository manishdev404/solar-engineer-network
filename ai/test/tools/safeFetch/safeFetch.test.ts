import { describe, expect, it, vi } from "vitest";
import { type Get, GetError, httpGet, isPrivateAddress } from "../../../src/tools/httpGet/httpGet";
import { createFetcher, looksBlocked } from "../../../src/tools/safeFetch/safeFetch";

const reply = (status: number, body = "", headers: Record<string, string> = {}) =>
  ({ status, body: Buffer.from(body), headers: { "content-type": "text/html", ...headers } });
const page = "<p>hello</p>";

function setup(routes: Record<string, () => ReturnType<typeof reply>>, maxPages = 10) {
  const get = vi.fn<Get>(async (url) => (routes[url.href] ?? (() => reply(404)))());
  const sleep = vi.fn(async () => {});
  return { get, sleep, fetcher: createFetcher({ maxPages, get, sleep }) };
}

describe("safeFetch", () => {
  it("reads an allowed page, and waits between requests to one host", async () => {
    const { fetcher, sleep } = setup({ "https://a.example/list": () => reply(200, page) });
    expect(await fetcher.fetchPage("https://a.example/list")).toMatchObject({ ok: true });
    expect(sleep).toHaveBeenCalledOnce(); // robots.txt first, then the page
  });

  it.each([
    ["https://www.google.co.in/maps", "blocked_site"], ["https://m.facebook.com/x", "blocked_site"],
    ["https://in.linkedin.com", "blocked_site"], ["https://www.justdial.com/a", "blocked_site"],
    ["file:///etc/passwd", "bad_url"], ["http://localhost:4000", "private_address"],
    ["http://127.1/", "private_address"], ["http://[::ffff:10.0.0.1]/", "private_address"],
  ])("refuses %s without any request", async (url, reason) => {
    const { fetcher, get } = setup({});
    expect(await fetcher.fetchPage(url)).toEqual({ ok: false, reason });
    expect(get).not.toHaveBeenCalled();
  });

  it("does not mistake a similar name for a blocked site", async () =>
    expect(await setup({}).fetcher.canFetch("https://solarx.com/")).toEqual({ ok: true }));

  it("obeys robots.txt, and stays away when robots.txt has a server error", async () => {
    const { fetcher, get } = setup({
      "https://a.example/robots.txt": () => reply(200, "User-agent: *\nDisallow: /private"),
      "https://b.example/robots.txt": () => reply(500),
    });
    expect(await fetcher.fetchPage("https://a.example/private/x")).toEqual({ ok: false, reason: "robots" });
    expect(await fetcher.fetchPage("https://b.example/")).toEqual({ ok: false, reason: "robots" });
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("tries three times on a timeout and on 500, but once on 403", async () => {
    const { fetcher, get } = setup({
      "https://a.example/slow": () => { throw new GetError("timeout"); },
      "https://a.example/broken": () => reply(500), "https://a.example/no": () => reply(403),
    });
    const calls = (path: string) => get.mock.calls.filter(([url]) => url.pathname === path).length;
    expect(await fetcher.fetchPage("https://a.example/slow")).toEqual({ ok: false, reason: "timeout" });
    expect(await fetcher.fetchPage("https://a.example/broken")).toEqual({ ok: false, reason: "http_500" });
    expect(await fetcher.fetchPage("https://a.example/no")).toEqual({ ok: false, reason: "http_403" });
    expect([calls("/slow"), calls("/broken"), calls("/no")]).toEqual([3, 3, 1]);
  });

  it("refuses a redirect to a private address or a blocked site", async () => {
    const { fetcher } = setup({
      "https://a.example/1": () => reply(302, "", { location: "http://169.254.169.254/latest" }),
      "https://a.example/2": () => reply(302, "", { location: "https://facebook.com/firm" }),
    });
    expect(await fetcher.fetchPage("https://a.example/1")).toEqual({ ok: false, reason: "private_address" });
    expect(await fetcher.fetchPage("https://a.example/2")).toEqual({ ok: false, reason: "blocked_site" });
  });

  it("stops at the page limit", async () => {
    const { fetcher } = setup({ "https://a.example/": () => reply(200, page) }, 1);
    await fetcher.fetchPage("https://a.example/");
    expect(await fetcher.fetchPage("https://a.example/")).toEqual({ ok: false, reason: "page_limit" });
  });
});

it("refuses a public name that points to a private address", () =>
  expect(httpGet(new URL("http://localhost:1/"))).rejects.toMatchObject({ problem: "private_address" }));

it("knows private and public addresses", () => {
  expect(["10.1.1.1", "192.168.1.1", "::1", "fd00::1", "::ffff:127.0.0.1"].map(isPrivateAddress)).toEqual(Array(5).fill(true));
  expect(["8.8.8.8", "2606:4700::1111"].map(isPrivateAddress)).toEqual([false, false]);
});

it("spots CAPTCHA and login walls, but not a normal page with a contact form", () => {
  expect(looksBlocked("<title>Just a moment...</title>")).toBe(true);
  expect(looksBlocked('<form><input type="password"></form>')).toBe(true);
  expect(looksBlocked(`<p>${"solar work ".repeat(200)}</p><div class="g-recaptcha"></div>`)).toBe(false);
});
