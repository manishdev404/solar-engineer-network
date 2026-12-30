import { beforeEach, expect, it, vi } from "vitest";
import { backend } from "../../../src/core/backendClient/backendClient";
import { callStructured } from "../../../src/core/model/model";
import { runDataset } from "../../../src/datasets/runDataset/runDataset";
import { extractPrompt } from "../../../src/datasets/applyRecipe/extract.prompt";
import { completeLeads } from "../../../src/websites/completeLeads/completeLeads";
import { fakeFetcher, fixture, recipe, source } from "../../helpers/helpers";

vi.mock("../../../src/core/model/model", () => ({ callStructured: vi.fn(), searchReady: () => false, CostLimitError: class extends Error {}, TruncatedError: class extends Error {} }));
vi.mock("../../../src/core/backendClient/backendClient", () => ({
  backend: { addStep: vi.fn(), saveLead: vi.fn(), updateDataset: vi.fn(), leads: vi.fn(), saveChecks: vi.fn(), score: vi.fn() },
}));
vi.mock("../../../src/websites/completeLeads/completeLeads", () => ({ completeLeads: vi.fn(async () => []) }));
const api = vi.mocked(backend);
const dataset = source({ recipe: recipe() });
const pages = fakeFetcher({ [dataset.url]: fixture("vendors.html") });
const summaries = () => api.addStep.mock.calls.map(([, step]) => step.summary).join("\n");

beforeEach(() => {
  vi.clearAllMocks();
  api.leads.mockResolvedValue([]);
  api.saveLead.mockResolvedValue({ businessId: "1", outcome: "created" });
});

it("saves only the chosen district, with the pincode found in the address", async () => {
  expect(await runDataset("r", dataset, { state: "Telangana", district: "Warangal", pincode: null }, pages)).toBeNull();
  expect(api.saveLead.mock.calls.map(([lead]) => [lead.business.name, lead.business.pincode])).toEqual([
    ["M/s Example Surya Solar", "506001"], ["Example Kiran Power Pvt Ltd", "506002"]]);
  expect(summaries()).toContain("Read 3 records, 2 match. Left out: 1 other district");
});

it("narrows to one pincode", async () => {
  await runDataset("r", dataset, { state: "Telangana", district: "Warangal", pincode: "506002" }, pages);
  expect(api.saveLead).toHaveBeenCalledTimes(1);
});

it("explains when nothing matches, and saves nothing", async () => {
  expect(await runDataset("r", dataset, { state: "Maharashtra", district: "Pune", pincode: null }, pages)).toContain("No business");
  expect(api.saveLead).not.toHaveBeenCalled();
});

it("saves the others when one business cannot be saved, and ends as failed at step 2", async () => {
  api.saveLead.mockRejectedValueOnce(new Error("down"));
  expect(await runDataset("r", dataset, { state: "Telangana", district: null, pincode: null }, pages))
    .toBe("Failed at step 2 (Save the companies): 1 company of 3 could not be saved");
  expect(summaries()).toContain("1 not saved");
  expect(completeLeads).toHaveBeenCalled();
});

it("marks the dataset broken when its layout changed", async () => {
  const changed = fakeFetcher({ [dataset.url]: "<p>New design</p>" });
  expect(await runDataset("r", dataset, { state: "Telangana", district: null, pincode: null }, changed)).toContain("layout");
  expect(api.updateDataset).toHaveBeenCalledWith("s1", { status: "broken" });
});

it("gives the admin's prompt to the model outside the page data, after the rules", () => {
  const prompt = extractPrompt({ text: "page", notes: null, wish: "only rooftop installers" });
  expect(prompt.system).toContain("only rooftop installers");
  expect(prompt.user).not.toContain("rooftop");
});

it("plans a new dataset by itself, then saves every business without a filter", async () => {
  vi.mocked(callStructured).mockResolvedValueOnce(recipe());
  expect(await runDataset("r", { ...dataset, recipe: null, status: "draft" }, null, pages)).toBeNull();
  expect(api.saveLead).toHaveBeenCalledTimes(3);
  expect(api.updateDataset).toHaveBeenCalledWith("s1", { recipe: recipe(), status: "draft" });
});

it("reads the text with the AI when the planned columns are wrong", async () => {
  vi.mocked(callStructured).mockResolvedValueOnce(recipe({ rowSelector: "#nothing tr" })).mockResolvedValue({ businesses: [] });
  expect(await runDataset("r", { ...dataset, recipe: null }, null, pages)).toContain("no businesses were found");
  expect(summaries()).toContain("the AI reads the text instead");
});

it("says so when no source opens, before paying for a plan", async () => {
  vi.mocked(callStructured).mockClear();
  expect(await runDataset("r", { ...dataset, recipe: null }, null, fakeFetcher({}))).toContain("could be opened");
  expect(callStructured).not.toHaveBeenCalled();
});

it("then looks for more about every company, and says how many went to the failure list", async () => {
  const full = { phone: "9", email: "a@b.in", address: "x", district: "Warangal", state: "Telangana", pincode: "506001" };
  api.leads.mockResolvedValue([full, { ...full, email: null }] as never);
  expect(await runDataset("r", dataset, null, pages)).toBeNull();
  expect(completeLeads).toHaveBeenCalledWith("r", pages, expect.anything(), expect.objectContaining({ onlyMissing: false }));
  expect(summaries()).toContain("1 companies still miss something and are on the failure list");
});

it("ends as failed when a later step is not finished", async () => {
  vi.mocked(completeLeads).mockResolvedValueOnce([{ step: 4, reason: "2 companies could not be looked up" }]);
  expect(await runDataset("r", dataset, null, pages)).toBe("Failed at step 4 (Websites and web): 2 companies could not be looked up");
  expect(summaries()).not.toContain("Done:");
});

it("says when a partner has a new contract, which is not a new lead", async () => {
  api.saveLead.mockResolvedValueOnce({ businessId: "1", outcome: "partner" });
  await runDataset("r", dataset, null, pages);
  expect(summaries()).toContain("is already our partner. Its new contract was added, and no new lead was made");
  expect(summaries()).toContain("2 new companies, 0 known already, 1 new contracts of our partners");
});
