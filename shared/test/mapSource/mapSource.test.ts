import { expect, it } from "vitest";
import { isMapUrl, mapPlaceUrl, mapPosition } from "../../src/index";

it("gives back the position that its own link holds", () => {
  const url = mapPlaceUrl("08f6", 17.4325, 78.45);
  expect(isMapUrl(url)).toBe(true);
  expect(mapPosition(url)).toEqual({ lat: 17.4325, lon: 78.45 });
});

it("has no position for another page, or for a link that is cut off", () => {
  expect(isMapUrl("https://example.com/#17/17.4/78.4")).toBe(false);
  expect(mapPosition("https://example.com/#17/17.4/78.4")).toBeNull();
  expect(mapPosition("https://explore.overturemaps.org/?feature=places.place.x")).toBeNull();
});
