import { readFileSync } from "node:fs";
import type { Dataset, ExtractedBusiness, SourceRecipe } from "@testabc/shared";
import type { Lead } from "../../src/core/lead/lead";
import type { MapPlace } from "../../src/tools/overture/placeRecord/placeRecord";
import type { FailReason, Fetcher } from "../../src/tools/safeFetch/safeFetch";

export const fixture = (name: string) => readFileSync(new URL(`../fixtures/${name}`, import.meta.url), "utf8");

export const source = (over: Partial<Dataset> = {}): Dataset => ({
  id: "s1", name: "Test list", url: "https://list.example/list", file_urls: [], kind: "html", state: "Telangana", department: null,
  districts: ["Warangal"], hint: null, recipe: null, status: "ready", is_official: true, ...over,
});

const noColumns = {
  name: null, gstin: null, phone: null, email: null, website: null, address: null,
  district: null, state: null, registeredState: null, pincode: null,
};
export const recipe = (over: Partial<SourceRecipe> = {}): SourceRecipe => ({
  kind: "html", mode: "table", rowSelector: "#vendors tr", headerRows: 1, pagination: null, files: [], state: null,
  columns: { ...noColumns, name: 1, address: 2, district: 3, phone: 4 }, requiredFields: ["name"], notes: "", ...over,
});

export const business = (over: Partial<ExtractedBusiness> = {}): ExtractedBusiness => ({
  name: "Example Surya Solar", kind: null, gstin: null, phone: null, email: null, website: null, address: null,
  district: null, state: null, registeredState: null, pincode: null, services: null, metadata: null, contract: null,
  evidenceText: "Example Surya Solar", sourceUrl: "https://list.example/list", ...over,
});

/** Serves fixed pages by address. A string that is a reason makes the page fail. */
export function fakeFetcher(pages: Record<string, string | { fail: FailReason }>): Fetcher {
  return {
    canFetch: async () => ({ ok: true }),
    fetchPage: async (url) => {
      const page = pages[url] ?? { fail: "http_404" as const };
      return typeof page === "string"
        ? { ok: true, url, body: Buffer.from(page), contentType: "text/html" } : { ok: false, reason: page.fail };
    },
  };
}

export const mapPlace = (over: Partial<MapPlace> = {}): MapPlace => ({
  id: over.name ?? "p1", name: "Example Surya Solar", phones: [], emails: [], websites: [], socials: [], address: null, locality: null, postcode: null,
  category: null, confidence: null, status: null, origin: null, lon: 79.6, lat: 17.9, ...over,
});

export const lead = (over: Partial<Lead> = {}): Lead => ({
  id: "1", name: "Example Surya Solar", rank: null, kind: "unknown", phone: null, address: null, pincode: null, gstin: null, email: null, website: null, district: null, state: null,
  services: [], needs_review: false, opted_out_at: null, closed_as: null, latest_verdict: null, google_place_id: null, business_sources: [], contracts: [], ...over,
});
