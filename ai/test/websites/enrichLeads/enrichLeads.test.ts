import { beforeEach, expect, it, vi } from "vitest";
import { backend } from "../../../src/core/backendClient/backendClient";
import type { Lead } from "../../../src/core/lead/lead";
import { callStructured, CostLimitError, searchReady, searchWeb } from "../../../src/core/model/model";
import { type Place, placesReady, searchPlaces } from "../../../src/tools/places/places";
import { enrichLeads } from "../../../src/websites/enrichLeads/enrichLeads";
import { knownWebsites } from "../../../src/websites/findWebsite/findWebsite";
import { usefulLinks } from "../../../src/websites/readWebsite/readWebsite";
import { business, fakeFetcher } from "../../helpers/helpers";

vi.mock("../../../src/core/model/model", () => ({ callStructured: vi.fn(), searchReady: vi.fn(), searchWeb: vi.fn(), CostLimitError: class extends Error {}, TruncatedError: class extends Error {} }));
vi.mock("../../../src/tools/places/places", () => ({ placesReady: vi.fn(), searchPlaces: vi.fn() }));
vi.mock("../../../src/core/backendClient/backendClient", () => ({ backend: { leads: vi.fn(), addDetails: vi.fn(), addStep: vi.fn() } }));
const api = vi.mocked(backend);
const model = vi.mocked(callStructured);
const summaries = () => api.addStep.mock.calls.map(([, step]) => step.summary).join("\n");

const lead = (over: Partial<Lead> = {}): Lead => ({
  id: "1", name: "M/s Surya Kiran Solar Pvt Ltd", rank: null, kind: "unknown", phone: null, address: null, pincode: null, gstin: null, email: null, website: null, district: "Pune", state: "Maharashtra",
  services: [], needs_review: false, opted_out_at: null, closed_as: null, contracts: [], latest_verdict: null, google_place_id: null,
  business_sources: [{ source_url: "https://list.example/", extracted: { phone: null, district: "Pune", pincode: null }, data_sources: { name: "List", is_official: true } }],
  ...over,
});
const home = `<h1>Surya Kiran Solar</h1><p>${"We install rooftop solar plants for homes and factories. ".repeat(3)}</p><nav><a href="/contact-us">Contact</a></nav>`;
const contact = "<p>Baner, Pune 411045</p><p>Phone: 9000000001</p><p>Certificate: ISO 9001</p>";
const site = { "https://suryakiran.example/": home, "https://suryakiran.example/contact-us": contact };
const answer = business({
  name: "Surya Kiran Solar", evidenceText: "Surya Kiran Solar", phone: "9000000001", pincode: "411045", gstin: "27ABCDE1234F1Z5", metadata: "Certificate: ISO 9001",
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  model.mockResolvedValue({ businesses: [answer] });
  api.addDetails.mockImplementation(async (id) => ({ businessId: id }));
  vi.mocked(placesReady).mockReturnValue(false);
});

it("adds what the business's own website says, and drops what it does not", async () => {
  api.leads.mockResolvedValue([lead({ email: "info@suryakiran.example" })]);
  await enrichLeads("r", fakeFetcher(site));
  expect(api.addDetails).toHaveBeenCalledTimes(1);
  const [id, details] = api.addDetails.mock.calls[0]!;
  expect(id).toBe("1");
  expect(details).toMatchObject({ runId: "r", googlePlaceId: null, business: {
    phone: "9000000001", pincode: "411045", gstin: null, website: "https://suryakiran.example", sourceUrl: "https://suryakiran.example/",
  } });
  expect(details.business.metadata).toContain("Certificate: ISO 9001\nWebsite pages read: https://suryakiran.example/ , https://suryakiran.example/contact-us");
});

it("refuses a website of another business without paying for the AI", async () => {
  api.leads.mockResolvedValue([lead({ name: "Tejas Rooftop", email: "tejas@suryakiran.example" })]);
  await enrichLeads("r", fakeFetcher(site));
  expect(model).not.toHaveBeenCalled();
  expect(api.addDetails).not.toHaveBeenCalled();
});

it("asks the map when nothing else is known, and only accepts the same name and district", async () => {
  const place = (over: Partial<Place>): Place =>
    ({ id: "p1", displayName: { text: "Surya Kiran Solar" }, formattedAddress: "Baner, Pune", websiteUri: "https://suryakiran.example/", ...over });
  vi.mocked(placesReady).mockReturnValue(true);
  api.leads.mockResolvedValue([lead()]);
  vi.mocked(searchPlaces).mockResolvedValueOnce([place({ formattedAddress: "Nashik" }), place({ displayName: { text: "Other Firm" } })]);
  await enrichLeads("r", fakeFetcher(site));
  expect(api.addDetails).not.toHaveBeenCalled();
  vi.mocked(searchPlaces).mockResolvedValueOnce([place({})]);
  await enrichLeads("r", fakeFetcher(site));
  expect(api.addDetails).toHaveBeenCalledWith("1", expect.objectContaining({ googlePlaceId: "p1" }));
});

it("says what is missing when there is no website and no map key", async () => {
  api.leads.mockResolvedValue([lead({ email: "surya@gmail.com" })]);
  await enrichLeads("r", fakeFetcher({}));
  expect(summaries()).toContain("Added details to 0 of 1 businesses. 1 have no website or company email. Add GOOGLE_PLACES_API_KEY");
});

it("does not read a website twice, and skips a business that opted out", async () => {
  const own = { source_url: "https://suryakiran.example/", extracted: { phone: null, district: null, pincode: null }, data_sources: null };
  api.leads.mockResolvedValue([lead({ website: "https://suryakiran.example/", business_sources: [own] }), lead({ opted_out_at: "2026-01-01" })]);
  await enrichLeads("r", fakeFetcher(site));
  expect(api.addStep).not.toHaveBeenCalled();
});

it("stops at the cost limit, or after many failures, without failing the run", async () => {
  api.leads.mockResolvedValue(Array.from({ length: 20 }, (_, i) => lead({ id: String(i), website: "https://suryakiran.example/" })));
  model.mockRejectedValue(new CostLimitError("cost limit"));
  await enrichLeads("r", fakeFetcher(site));
  expect(summaries()).toContain("Stopped early: cost limit");
  vi.stubEnv("COMPANIES_AT_ONCE", "3");
  model.mockReset().mockRejectedValue(new Error("daily limit"));
  await enrichLeads("r", fakeFetcher(site));
  expect(model.mock.calls.length).toBeLessThan(10);
  expect(summaries()).toContain("failed in a row");
});

it("uses the domain of a company email, never of a mail provider", () => {
  expect(knownWebsites({ website: null, email: "info@surya.in" })).toEqual(["https://surya.in/", "http://www.surya.in/"]);
  for (const email of ["a@gmail.com", "a@yahoo.co.in", "a@rediffmail.com", "a@mahadiscom.gov.in", null]) {
    expect(knownWebsites({ website: null, email }), String(email)).toEqual([]);
  }
});

it("follows only contact and about pages of the same site", () =>
  expect(usefulLinks('<a href="/about">A</a><a class="x" href="contact.html">C</a><a href="https://other.example/contact">O</a><a href="/blog">B</a>', "https://s.example/"))
    .toEqual(["https://s.example/contact.html", "https://s.example/about"]));

const directory = `<h1>Solar firms in Pune</h1><p>Surya Kiran Solar, Baner, Pune 411045, 90000 00001, GSTIN 27ABCDE1234F1Z5</p>`;
const known = { phone: "9000000001", address: "Baner, Pune" };

it("searches the web with what the list gave, and reads the website and a directory", async () => {
  vi.mocked(searchReady).mockReturnValue(true);
  vi.mocked(searchWeb).mockResolvedValue("https://suryakiran.example/contact-us\nhttps://directory.example/pune.");
  api.leads.mockResolvedValue([lead(known)]);
  model.mockResolvedValueOnce({ businesses: [answer] }).mockResolvedValueOnce({ businesses: [business({
    name: "Surya Kiran Solar", gstin: "27ABCDE1234F1Z5", phone: "90000 00001",
    evidenceText: "Surya Kiran Solar, Baner, Pune 411045, 90000 00001, GSTIN 27ABCDE1234F1Z5" })] });
  await enrichLeads("r", fakeFetcher({ ...site, "https://suryakiran.example": home, "https://directory.example/pune": directory }));
  expect(vi.mocked(searchWeb).mock.calls[0]![0].prompt.user).toContain("Phone: 9000000001\nAddress: Baner, Pune");
  expect(api.addDetails.mock.calls.map(([, { business: b }]) => [b.website, b.gstin, b.sourceUrl])).toEqual([
    ["https://suryakiran.example", null, "https://suryakiran.example"], [null, "27ABCDE1234F1Z5", "https://directory.example/pune"]]);
});

it("refuses a page from the search that has the name but none of the facts we know", async () => {
  vi.mocked(searchReady).mockReturnValue(true);
  vi.mocked(searchWeb).mockResolvedValue("https://suryakiran.example/\nhttps://directory.example/pune");
  api.leads.mockResolvedValue([lead({ phone: "9111111111" })]);
  await enrichLeads("r", fakeFetcher({ ...site, "https://suryakiran.example": home, "https://directory.example/pune": directory }));
  expect(model).not.toHaveBeenCalled();
  expect(api.addDetails).not.toHaveBeenCalled();
});

it("looks again in a batch only when something is still missing, and says why it stopped", async () => {
  const own = { source_url: "https://suryakiran.example/", extracted: { phone: null, district: null, pincode: null }, data_sources: null };
  const full = { phone: "9000000001", email: "a@suryakiran.example", address: "Baner", pincode: "411045" };
  api.leads.mockResolvedValue([lead({ id: "full", ...full, business_sources: [own] }), lead({ id: "half", ...full, address: null, business_sources: [own] })]);
  expect(await enrichLeads("r", fakeFetcher(site), { again: true })).toBeNull();
  expect(api.addDetails.mock.calls.map(([id]) => id)).toEqual(["half"]);
  model.mockRejectedValue(new CostLimitError("cost limit"));
  expect(await enrichLeads("r", fakeFetcher(site), { again: true })).toBe("cost limit. 1 company left to look up");
});

it("keeps what the websites say when the web cannot be searched, and searches no more in this run", async () => {
  vi.mocked(searchReady).mockReturnValue(true);
  vi.mocked(searchWeb).mockRejectedValue(new Error("limit is used up"));
  api.leads.mockResolvedValue([...Array.from({ length: 8 }, (_, i) => lead({ id: `none${i}` })), lead({ id: "own", website: "https://suryakiran.example/" })]);
  await enrichLeads("r", fakeFetcher(site));
  expect(api.addDetails.mock.calls.map(([id]) => id)).toEqual(["own"]);
  // Three searches run at the same time, so only these could ask.
  expect(vi.mocked(searchWeb).mock.calls.length).toBeLessThanOrEqual(3);
  expect(summaries()).toContain("8 still need a web search");
  // This company misses its address, so Gemini may be asked first.
  expect(model.mock.calls[0]![0].gemini).toBe("first");
});

it("finds the website by the company's name before it pays for a web search", async () => {
  vi.mocked(searchReady).mockReturnValue(true);
  vi.mocked(searchWeb).mockResolvedValue("NONE");
  const guessed = { "https://suryakiransolar.com/": home, "https://suryakiransolar.com/contact-us": contact };
  const full = { email: "surya@gmail.com", address: "Baner", pincode: "411045" };
  model.mockResolvedValue({ businesses: [answer] });
  // The phone is what it misses, and the PIN code on the page proves that this is the same company.
  api.leads.mockResolvedValue([lead(full)]);
  await enrichLeads("r", fakeFetcher(guessed));
  expect(api.addDetails).toHaveBeenCalledWith("1", expect.objectContaining({ business: expect.objectContaining({ phone: "9000000001" }) }));
  expect(searchWeb).not.toHaveBeenCalled();
});

it("does not use a guessed website of another company with the same name", async () => {
  vi.mocked(searchReady).mockReturnValue(true);
  vi.mocked(searchWeb).mockResolvedValue("NONE");
  api.leads.mockResolvedValue([lead({ phone: "9111111111" })]);
  await enrichLeads("r", fakeFetcher({ "https://suryakiransolar.com/": home, "https://suryakiransolar.com/contact-us": contact }));
  expect(model).not.toHaveBeenCalled();
  expect(api.addDetails).not.toHaveBeenCalled();
  expect(searchWeb).toHaveBeenCalledTimes(1);
});
