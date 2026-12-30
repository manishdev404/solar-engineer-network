import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cut, detectLanguage, translate } from "../../../src/tools/sarvam/sarvam";

vi.mock("../../../src/core/env/env", () => ({ loadEnv: () => ({ SARWAM_AI_API_KEY: "sarvam-key" }) }));
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const how = { from: "en-IN", to: "te-IN", style: "formal" } as const;
const echo = vi.fn(async (_url: unknown, options: RequestInit) => Response.json({ translated_text: `<${JSON.parse(String(options.body)).input}>`, language_code: "te-IN" }));
async function finish<T>(work: Promise<T>): Promise<T> { work.catch(() => {}); await vi.runAllTimersAsync(); return work; }

it("keeps the paragraphs and sends the key only in its header", async () => {
  vi.stubGlobal("fetch", echo);
  expect(await finish(translate("Hello\n\nPlease reply.\n---", how))).toBe("<Hello>\n\n<Please reply.>\n---");
  const [url, options] = echo.mock.calls[0]!;
  expect(url).toBe("https://api.sarvam.ai/translate");
  expect(options.headers).toMatchObject({ "api-subscription-key": "sarvam-key" });
  expect(JSON.parse(String(options.body))).toEqual({ input: "Hello", source_language_code: "en-IN", target_language_code: "te-IN", model: "sarvam-translate:v1", mode: "formal", speaker_gender: "Male" });
  expect(await finish(detectLanguage("హలో"))).toBe("te-IN");
});

it("cuts a long line after a sentence or a word and loses nothing", () => {
  expect(cut("One two. Three four. Five", 15)).toEqual(["One two.", "Three four.", "Five"]);
  expect(cut("aaaa bbbb cccc", 9)).toEqual(["aaaa", "bbbb cccc"]);
  expect(cut("abcdefgh", 3).join("")).toBe("abcdefgh");
});

it("tries again when Sarvam is busy, but not with a wrong key", async () => {
  const busy = vi.fn().mockResolvedValueOnce(new Response("busy", { status: 503 })).mockResolvedValue(Response.json({ translated_text: "x" }));
  vi.stubGlobal("fetch", busy);
  expect(await finish(translate("Hello", how))).toBe("x");
  const refused = vi.fn(async () => new Response("invalid key", { status: 403 }));
  vi.stubGlobal("fetch", refused);
  await expect(finish(translate("Hello", how))).rejects.toThrow("403");
  expect(refused).toHaveBeenCalledTimes(1);
});
