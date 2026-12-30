import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { atOnce } from "../../core/atOnce/atOnce";
import { slots } from "../../core/slots/slots";
import { USER_AGENT } from "../httpGet/httpGet";
import { guardProxy } from "../guardProxy/guardProxy";

const TIMEOUT_MS = 30_000;
const MAX_BYTES = 15 * 1024 * 1024;
const launcher = createRequire(import.meta.url).resolve("@context-dot-dev/blood-browser/launcher.cjs");

/** For the whole service, because all runs share the memory of this computer. */
const browsers = slots(() => atOnce().BROWSERS_AT_ONCE);

export type Render = (url: string) => Promise<string | null>;

/**
 * Opens a page in Blood Browser and gives its HTML after the scripts have run, or null if that fails.
 * It does not read robots.txt itself, so call it only for a page that safeFetch has allowed.
 */
export const renderPage: Render = async (url) => {
  if (!/^https?:\/\//i.test(url)) return null; // never file:, and never read as an option
  const proxy = await guardProxy();
  return browsers(() => new Promise((resolve) => {
    execFile(process.execPath, [
      launcher, "html", "--proxy", proxy, "--user-agent", USER_AGENT, "--timeout", String(TIMEOUT_MS),
      "--block", "image", "--block", "font", "--block", "media", url,
    ], {
      timeout: TIMEOUT_MS + 5000, maxBuffer: MAX_BYTES,
      // Our keys are in the environment. The browser runs code from web pages, so it gets none of them.
      env: { PATH: process.env.PATH, HOME: process.env.HOME },
    }, (error, stdout) => resolve(error || !stdout.trim() ? null : stdout));
  }));
};
