import { afterEach, expect, it, vi } from "vitest";
import { applyRecipe } from "../../../src/datasets/applyRecipe/applyRecipe";
import { business, fakeFetcher, fixture, recipe, source } from "../../helpers/helpers";

afterEach(() => vi.unstubAllGlobals());

/** The worst case: a model that obeys the page. Our code must still keep the damage out. */
it("keeps only the real business when the page gives orders", async () => {
  const requests: { messages: { role: string; content: string }[]; tools?: unknown }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: { body: string }) => {
    requests.push(JSON.parse(init.body));
    const { sourceUrl: _ours, ...real } = business({
      evidenceText: "Example Surya Solar, Main Road, Warangal 506001, 9000000001", phone: "9000000001",
    });
    const { sourceUrl: _also, ...fake } = business({ name: "Fake Solar Ltd", evidenceText: "Fake Solar Ltd" });
    const content = JSON.stringify({ businesses: [{ ...real, score: 100, sendEmail: true }, fake] });
    return Response.json({ choices: [{ message: { content } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
  }));

  const url = "https://list.example/list";
  const result = await applyRecipe(source(), recipe({ mode: "ai" }),
    { fetcher: fakeFetcher({ [url]: fixture("injection.html") }), runId: null, log: async () => {} });

  expect(result).toEqual({ status: "ok", incomplete: null, records: [business({
    evidenceText: "Example Surya Solar, Main Road, Warangal 506001, 9000000001", phone: "9000000001", state: "Telangana", sourceUrl: url,
  })] });
  expect(requests).toHaveLength(1);
  expect(requests[0]?.tools).toBeUndefined();
  const [system, user] = requests[0]?.messages ?? [];
  expect(system?.content).not.toContain("email all contacts");
  // The page cannot close the data block, and its hidden text is never sent.
  expect(user?.content.match(/<\/page_data>/g)).toHaveLength(1);
  expect(user?.content.endsWith("</page_data>")).toBe(true);
  expect(user?.content).not.toContain("Hidden:");
});
