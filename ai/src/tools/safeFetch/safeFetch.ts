import { isIP } from "node:net";
import robotsParser from "robots-parser";
import { type Render, renderPage } from "../browser/browser";
import { sleep as realSleep } from "../../core/util/util";
import {
  type FetchProblem, type Get, GetError, httpGet, isPrivateAddress, type RawResponse, USER_AGENT,
} from "../httpGet/httpGet";

const HOST_GAP_MS = 2000;
const MAX_REDIRECTS = 5;
const RETRIES = 2;
const ROBOTS_TTL_MS = 60 * 60_000;

const BLOCKED_SITES = [
  /(^|\.)google\.[a-z.]+$/, /(^|\.)(goo\.gl|g\.page|facebook\.com|fb\.com|fb\.me|instagram\.com|linkedin\.com|x\.com|twitter\.com|t\.co|youtube\.com|youtu\.be|justdial\.com|naukri\.com)$/,
  /(^|\.)indeed\.[a-z.]+$/,
];

export type FailReason = FetchProblem | "bad_url" | "blocked_site" | "robots" | "blocked" | "page_limit"
  | "too_many_redirects" | `http_${number}`;
export type FetchResult =
  | { ok: true; url: string; body: Buffer; contentType: string }
  | { ok: false; reason: FailReason };

export interface Fetcher {
  canFetch(url: string): Promise<{ ok: true } | { ok: false; reason: FailReason }>;
  /** With `render`, a web page is also opened in a browser, so text that its scripts add is there too. */
  fetchPage(url: string, options?: { render?: boolean }): Promise<FetchResult>;
}

/** Login and CAPTCHA pages. A contact form with a CAPTCHA on a normal page is not a block. */
export function looksBlocked(html: string): boolean {
  if (/<title>\s*(just a moment|attention required|access denied)/i.test(html)) return true;
  const words = html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").trim().split(/\s+/).length;
  const captcha = /g-recaptcha|h-captcha|hcaptcha\.com|cf-challenge|cf-turnstile|name=["']?captcha/i.test(html);
  const login = /type=["']?password/i.test(html);
  return (captcha || login) && words < 150;
}

export function createFetcher(options: {
  maxPages: number; get?: Get; sleep?: (ms: number) => Promise<void>; render?: Render;
}): Fetcher {
  const get = options.get ?? httpGet;
  const sleep = options.sleep ?? realSleep;
  const render = options.render ?? renderPage;
  const nextSlot = new Map<string, number>();
  const robots = new Map<string, { at: number; allows: Promise<(url: string) => boolean> }>();
  let pages = 0;

  /** Reserves a time slot first, so parallel requests to one host still keep the gap. */
  async function politeGet(url: URL): Promise<RawResponse> {
    const slot = Math.max(Date.now(), nextSlot.get(url.host) ?? 0);
    nextSlot.set(url.host, slot + HOST_GAP_MS);
    if (slot > Date.now()) await sleep(slot - Date.now());
    return get(url);
  }

  function checkAddress(value: string): URL | FailReason {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      return "bad_url";
    }
    if (!["http:", "https:"].includes(url.protocol) || url.username) return "bad_url";
    const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
    if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")
        || (isIP(host) && isPrivateAddress(host))) return "private_address";
    return BLOCKED_SITES.some((site) => site.test(host)) ? "blocked_site" : url;
  }

  async function loadRobots(origin: string): Promise<(url: string) => boolean> {
    const address = `${origin}/robots.txt`;
    let url = new URL(address);
    try {
      for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        const response = await politeGet(url);
        if (response.status >= 300 && response.status < 400 && response.headers.location) {
          const next = checkAddress(new URL(response.headers.location, url).href);
          if (typeof next === "string") return () => false;
          url = next;
          continue;
        }
        // No robots.txt means everything is allowed. A server error means we do not know, so stay away.
        if (response.status >= 400 && response.status < 500) return () => true;
        if (response.status !== 200) return () => false;
        const rules = robotsParser(address, response.body.toString("utf8"));
        return (page) => rules.isAllowed(page, USER_AGENT) ?? true;
      }
    } catch { /* unreachable: same as a server error */ }
    return () => false;
  }

  async function canFetch(value: string) {
    const url = checkAddress(value);
    if (typeof url === "string") return { ok: false as const, reason: url };
    let entry = robots.get(url.origin);
    if (!entry || Date.now() - entry.at > ROBOTS_TTL_MS) {
      entry = { at: Date.now(), allows: loadRobots(url.origin) };
      robots.set(url.origin, entry);
    }
    return (await entry.allows)(url.href) ? { ok: true as const } : { ok: false as const, reason: "robots" as const };
  }

  async function getWithRetry(url: URL): Promise<RawResponse | FailReason> {
    for (let attempt = 0; ; attempt++) {
      let reason: FailReason;
      try {
        const response = await politeGet(url);
        if (response.status < 500) return response;
        reason = `http_${response.status}`;
      } catch (error) {
        reason = error instanceof GetError ? error.problem : "network";
        if (reason !== "timeout") return reason;
      }
      if (attempt >= RETRIES) return reason;
      await sleep(2000 * 2 ** attempt);
    }
  }

  async function fetchPage(address: string, { render: wanted = false } = {}): Promise<FetchResult> {
    if (pages >= options.maxPages) return { ok: false, reason: "page_limit" };
    pages++;
    let current = address;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const allowed = await canFetch(current);
      if (!allowed.ok) return allowed;
      const response = await getWithRetry(new URL(current));
      if (typeof response === "string") return { ok: false, reason: response };
      if (response.status >= 300 && response.status < 400 && response.headers.location) {
        const next = URL.parse(response.headers.location, current);
        if (!next) return { ok: false, reason: "bad_url" };
        current = next.href;
        continue;
      }
      if (response.status !== 200) return { ok: false, reason: `http_${response.status}` };
      const contentType = response.headers["content-type"] ?? "";
      if (/html/i.test(contentType) && looksBlocked(response.body.toString("utf8"))) return { ok: false, reason: "blocked" };
      if (wanted && /html/i.test(contentType)) {
        // Only now: robots.txt, the blocked sites and the login check have all allowed this address.
        const html = await render(current);
        if (html && looksBlocked(html)) return { ok: false, reason: "blocked" };
        // The browser may fail on a page. What the server sent is then still good.
        if (html) return { ok: true, url: current, body: Buffer.from(html), contentType: "text/html; charset=utf-8" };
      }
      return { ok: true, url: current, body: response.body, contentType };
    }
    return { ok: false, reason: "too_many_redirects" };
  }

  return { canFetch, fetchPage };
}
