import { MemorySaver } from "@langchain/langgraph";
import type { StartDataset } from "@testabc/shared";
import { beforeEach, expect, it, vi } from "vitest";
import { backend } from "../../../src/core/backendClient/backendClient";
import type { Lead } from "../../../src/core/lead/lead";
import { callStructured, CostLimitError } from "../../../src/core/model/model";
import { startDataset } from "../../../src/datasets/startDataset/startDataset";
import { openMap } from "../../../src/tools/overture/openMap/openMap";
import { business, fakeFetcher, lead, mapPlace, recipe, source } from "../../helpers/helpers";

vi.mock("../../../src/core/model/model", () => ({ callStructured: vi.fn(), searchReady: () => false, CostLimitError: class extends Error {}, TruncatedError: class extends Error {} }));
vi.mock("../../../src/tools/places/places", () => ({ placesReady: () => false, searchPlaces: vi.fn() }));
vi.mock("../../../src/tools/overture/openMap/openMap", () => ({ openMap: vi.fn() }));
vi.mock("../../../src/core/backendClient/backendClient", () => ({
  backend: { addStep: vi.fn(), saveLead: vi.fn(), updateDataset: vi.fn(), leads: vi.fn(), addDetails: vi.fn(), saveChecks: vi.fn(), score: vi.fn() },
}));
const api = vi.mocked(backend);
const model = vi.mocked(callStructured);

/** Each company has its own long part of the page, so the AI reads every company in another piece. */
const NAMES = ["asha", "tejas", "kiran"];
const nameOf = (one: string) => `Example ${one} Solar`;
const list = source({ recipe: recipe({ mode: "ai" }) });
const filler = Array.from({ length: 100 }, (_, i) => `This is line ${i} of the notes, which holds no company at all.`).join("</p><p>");
const site = (one: string) => `<h1>${nameOf(one)}</h1><p>${"We install rooftop solar plants for homes. ".repeat(5)}</p><p>Work finished in March 2026</p>`;
const PAGES = {
  [list.url]: NAMES.map((one) => `<p>${filler}</p><p>${nameOf(one)}</p><p>${filler}</p>`).join(""),
  ...Object.fromEntries(NAMES.map((one) => [`https://${one}.example/`, site(one)])),
};

let saver: MemorySaver;
let leads: Map<string, Lead>;
/** What was done, such as "read asha" or "map tejas". */
let done: string[];
/** What must fail now, in the same words. */
let broken: Map<string, Error>;
/** Every question that the AI answered. */
let answered: string[];
const work = (what: string) => {
  done.push(what);
  const error = broken.get(what);
  if (error) throw error;
};
const inText = (text: string) => NAMES.find((one) => text.includes(nameOf(one)));
const log = () => api.addStep.mock.calls.map(([, step]) => step.summary).join("\n");
/** Two pieces of the text overlap, so one company can be read in both. */
const of = (step: string) => [...new Set(done.filter((what) => what.startsWith(step)))].sort();
const all = (step: string) => NAMES.map((one) => `${step} ${one}`).sort();

const start = (over: Partial<StartDataset> = {}) =>
  startDataset({ runId: "r", source: list, filter: null, ...over }, fakeFetcher(PAGES), async () => saver);
/** Starts once with a problem. Returns the reason, and forgets what was done so far. */
async function failWith(...problems: [string, Error][]): Promise<string> {
  broken = new Map(problems);
  const reason = await start().catch((error: Error) => error.message);
  expect(reason).not.toBeNull();
  broken = new Map();
  done = [];
  api.addStep.mockClear();
  return reason ?? "";
}

beforeEach(() => {
  vi.resetAllMocks();
  saver = new MemorySaver();
  leads = new Map();
  done = [];
  broken = new Map();
  answered = [];
  model.mockImplementation(async (options) => {
    const text = options.prompt.user;
    const one = inText(text);
    if (options.node === "scout") {
      if (one) work(`read ${one}`);
      answered.push(text);
      return { businesses: one ? [business({ name: nameOf(one), evidenceText: nameOf(one) })] : [] };
    }
    if (options.node === "analyst") {
      work(`evidence ${one}`);
      return { quote: null, date: null };
    }
    work(`site ${one}`);
    return { businesses: [business({ name: nameOf(one ?? ""), evidenceText: nameOf(one ?? "") })] };
  });
  api.saveLead.mockImplementation(async ({ business: { name } }) => {
    const id = inText(name) ?? "";
    work(`save ${id}`);
    const outcome = leads.has(id) ? "merged" : "created";
    if (!leads.has(id)) leads.set(id, lead({ id, name, state: "Telangana", website: `https://${id}.example/` }));
    return { businessId: id, outcome };
  });
  api.leads.mockImplementation(async () => [...leads.values()]);
  api.addDetails.mockImplementation(async (id, { business: { sourceUrl } }) => {
    const known = leads.get(id)!;
    leads.set(id, { ...known, business_sources: [...known.business_sources, { source_url: sourceUrl, extracted: { phone: null, district: null, pincode: null }, data_sources: null }] });
    return { businessId: id };
  });
  api.score.mockImplementation(async (id) => {
    work(`check ${id}`);
    leads.set(id, { ...leads.get(id)!, latest_verdict: "not_enough_evidence" });
    return { score: null, verdict: "not_enough_evidence" };
  });
  vi.mocked(openMap).mockResolvedValue({
    close: vi.fn(), solar: vi.fn(),
    find: async ({ name }) => {
      work(`map ${inText(name)}`);
      return { place: mapPlace({ name }), because: "the same name" };
    },
  });
});

it("does all five steps, ends as completed although details are missing, and keeps no progress", async () => {
  expect(await start()).toBeNull();
  for (const step of ["read", "save", "map", "site", "check"]) expect(of(step), step).toEqual(all(step));
  expect(log()).toContain("Done: 3 companies still miss something");
  expect(Object.keys(saver.storage).filter((name) => name.startsWith("list:"))).toEqual([]);
});

it("step 1: reads only the part of the list that is left, and saves only its company", async () => {
  expect(await failWith(["read tejas", new CostLimitError("This run reached its AI cost limit of $1")]))
    .toMatch(/^Failed at step 1 \(Read the list\): the list was not read to the end: This run reached its AI cost limit of \$1\. Pieces of the text that are left: \d/);
  // The one that was read is saved, looked up and checked all the same.
  expect([...leads.values()].map((one) => [one.id, one.latest_verdict])).toEqual([["asha", "not_enough_evidence"]]);
  expect(await start()).toBeNull();
  expect(done.filter((what) => what.endsWith("asha"))).toEqual([]);
  for (const step of ["read", "save", "map", "site", "check"]) expect(of(step), step).toEqual([`${step} kiran`, `${step} tejas`]);
  expect(new Set(answered).size).toBe(answered.length);
  expect(log()).toContain("Continuing Test list where it stopped, at step 1");
});

it("step 2: saves only the company that failed, without reading the list", async () => {
  expect(await failWith(["save tejas", new Error("odd value")])).toBe("Failed at step 2 (Save the companies): 1 company of 3 could not be saved");
  expect(await start()).toBeNull();
  expect(done.sort()).toEqual(["check tejas", "evidence tejas", "map tejas", "save tejas", "site tejas"]);
  expect(log()).toContain("at step 2 (Save the companies)");
});

it("step 3: looks up only the company that failed", async () => {
  expect(await failWith(["map tejas", new Error("odd")])).toBe("Failed at step 3 (Look on the map): 1 company could not be looked up on the map");
  expect(await start()).toBeNull();
  // The map gave it a new source, so it is checked again. The others are not touched.
  expect(done.sort()).toEqual(["check tejas", "map tejas"]);
  expect(log()).toContain("at step 3 (Look on the map)");
});

it("step 4: opens only the website that failed", async () => {
  expect(await failWith(["site tejas", new Error("AI is down")])).toBe("Failed at step 4 (Websites and web): 1 company could not be looked up");
  expect(await start()).toBeNull();
  expect(done.sort()).toEqual(["check tejas", "site tejas"]);
  expect(log()).toContain("at step 4 (Websites and web)");
});

it("step 4: says how many are left at the cost limit, and goes on with those", async () => {
  const reason = await failWith(["site asha", new CostLimitError("cost limit")], ["site tejas", new CostLimitError("cost limit")], ["site kiran", new CostLimitError("cost limit")]);
  expect(reason).toContain("Failed at step 4 (Websites and web): cost limit. 3 companies left to look up");
  expect(await start()).toBeNull();
  expect(of("site")).toEqual(all("site"));
  expect([...of("read"), ...of("save"), ...of("map")]).toEqual([]);
});

it("step 5: checks only the company that failed, and does not pay for its proof again", async () => {
  expect(await failWith(["check tejas", new Error("odd")])).toBe("Failed at step 5 (Check and score): 1 company could not be checked");
  expect(await start()).toBeNull();
  expect(done).toEqual(["check tejas"]);
  expect(log()).toContain("at step 5 (Check and score)");
});

it("step 5: a check that the AI could not do is not finished", async () => {
  expect(await failWith(["evidence tejas", new Error("AI is down")])).toContain("Failed at step 5");
  expect(await start()).toBeNull();
  expect(done.sort()).toEqual(["check tejas", "evidence tejas"]);
});

it("a step that breaks as a whole is named, and the steps before it are not done again", async () => {
  api.leads.mockRejectedValueOnce(new Error("The backend replied 500"));
  expect(await failWith()).toBe("Failed at step 3 (Look on the map): The backend replied 500");
  expect(await start()).toBeNull();
  expect([...of("read"), ...of("save")]).toEqual([]);
  expect(of("map")).toEqual(all("map"));
});

it("leaves the words of a lost backend as they are, because the backend then continues the run by itself", async () => {
  api.leads.mockRejectedValueOnce(new Error("The backend is not reachable"));
  expect(await failWith()).toBe("The backend is not reachable");
});

it("a completed run looks up only the companies that miss something, even those that were looked up before", async () => {
  await start();
  const full = { phone: "9000000001", email: "a@asha.example", address: "x", district: "Warangal", pincode: "506001" };
  leads.set("asha", { ...leads.get("asha")!, ...full });
  // Nothing was found on the map for this one.
  leads.set("tejas", { ...leads.get("tejas")!, business_sources: [] });
  done = [];
  expect(await start({ missing: true, part: 1 })).toBeNull();
  expect([...of("read"), ...of("save")]).toEqual([]);
  expect(done.filter((what) => what.endsWith("asha"))).toEqual([]);
  expect(of("map")).toEqual(["map tejas"]);
  expect(of("site")).toEqual(["site kiran", "site tejas"]);
  expect(of("check")).toEqual(["check kiran", "check tejas"]);
});

it("continues a second look where it stopped, and still checks a company that got its last detail", async () => {
  await start();
  done = [];
  const again = { missing: true, part: 1 };
  broken.set("check tejas", new Error("odd"));
  expect(await start(again)).toContain("Failed at step 5");
  leads.set("tejas", { ...leads.get("tejas")!, phone: "9000000001", email: "a@b.example", address: "x", district: "Warangal", pincode: "506001" });
  broken.clear();
  done = [];
  expect(await start(again)).toBeNull();
  expect(of("check")).toEqual(["check tejas"]);
  expect([...of("site"), ...of("map")]).toEqual([]);
});

it("a new run of the same list starts at step 1 after a failure", async () => {
  await failWith(["map tejas", new Error("odd")]);
  expect(await start({ runId: "another" })).toBeNull();
  expect(of("read")).toEqual(all("read"));
  expect(log()).toContain("Reading all of Test list");
});

it("starts at step 1 when the prompt, the address or the files are different, or the backend asks for a new part", async () => {
  const file = "http://localhost:3000/dataset-files/11111111-1111-4111-8111-111111111111/a.csv";
  for (const over of [{ source: { ...list, hint: "only rooftop" } }, { source: { ...list, url: "https://new.example/" } }, { source: { ...list, file_urls: [file] } }, { part: 1 }]) {
    saver = new MemorySaver();
    leads.clear();
    await failWith(["map tejas", new Error("odd")]);
    await start(over);
    expect(log(), JSON.stringify(over).slice(0, 60)).toContain("Reading all of Test list");
  }
});

it("an old run whose log proves that all was saved starts at step 3 with its companies", async () => {
  for (const id of NAMES) leads.set(id, lead({ id, name: nameOf(id), state: "Telangana" }));
  expect(await start({ saved: true })).toBeNull();
  expect([...of("read"), ...of("save")]).toEqual([]);
  expect(of("map")).toEqual(all("map"));
});

it("uses the saved progress first, even when the log says that all was saved", async () => {
  await failWith(["save tejas", new Error("odd")]);
  expect(await start({ saved: true })).toBeNull();
  expect(of("save")).toEqual(["save tejas"]);
});

it("goes on after the page limit with the pages that are left", async () => {
  const table = (name: string, next: string) => `<table id="vendors"><tr><th>No</th></tr><tr><td>1</td><td>${name}</td><td>a</td><td>b</td><td>c</td></tr></table><a rel="next" href="${next}">Next</a>`;
  const paged = source({ recipe: recipe({ pagination: { nextSelector: "a[rel=next]" } }) });
  const next = "https://list.example/2";
  const pages: Parameters<typeof fakeFetcher>[0] = { ...PAGES, [paged.url]: table(nameOf("asha"), next), [next]: { fail: "page_limit" } };
  const opened: string[] = [];
  const run = () => {
    const fetcher = fakeFetcher(pages);
    return startDataset({ runId: "r", source: paged, filter: null }, { ...fetcher, fetchPage: async (url, options) => { opened.push(url); return fetcher.fetchPage(url, options); } }, async () => saver);
  };
  expect(await run()).toContain("Failed at step 1 (Read the list): the list was not read to the end: these could not be read: page 2 and the pages after it");
  opened.length = 0;
  pages[next] = table(nameOf("tejas"), "/2");
  expect(await run()).toBeNull();
  expect(opened).not.toContain(paged.url);
  expect(of("save")).toEqual(["save asha", "save tejas"]);
});
