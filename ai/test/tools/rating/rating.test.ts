import { beforeEach, expect, it, vi } from "vitest";
import { loadEnv } from "../../../src/core/env/env";
import { findRating } from "../../../src/tools/rating/rating";

vi.mock("../../../src/core/env/env", () => ({ loadEnv: vi.fn() }));
const web = vi.fn();
vi.stubGlobal("fetch", web);
const company = { name: "Surya Kiran Solar Pvt Ltd", district: "Warangal", state: "Telangana", pincode: "506001" };
const place = { id: "p1", displayName: { text: "Surya Kiran Solar" }, formattedAddress: "Hanamkonda, Warangal, Telangana 506001", rating: 4.4, userRatingCount: 37 };
const answer = (places: unknown[]) => web.mockResolvedValue(new Response(JSON.stringify({ places })));
beforeEach(() => { web.mockReset(); vi.mocked(loadEnv).mockReturnValue({ GOOGLE_PLACES_API_KEY: "k" } as never); });

it("asks nobody without a key", async () => {
  vi.mocked(loadEnv).mockReturnValue({} as never);
  expect(await findRating(company)).toEqual({ status: "no_key" });
  expect(web).not.toHaveBeenCalled();
});

it("gives the rating of the same company, from the official API", async () => {
  answer([place]);
  expect(await findRating(company)).toEqual({ status: "found", placeId: "p1", rating: 4.4, reviews: 37, url: expect.stringContaining("p1") });
  const [address, options] = web.mock.calls[0]!;
  expect(address).toBe("https://places.googleapis.com/v1/places:searchText");
  expect(options.headers["x-goog-fieldmask"]).toContain("places.userRatingCount");
});

it("shows no rating of another company, or of one in another place", async () => {
  answer([{ ...place, displayName: { text: "Tejas Rooftop" } }, { ...place, formattedAddress: "Pune 411045" }]);
  expect(await findRating(company)).toEqual({ status: "not_found" });
});
