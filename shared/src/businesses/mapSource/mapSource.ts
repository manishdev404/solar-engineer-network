/** Overture Maps is open data that may be stored. This is the page where a person can see one of its places. */
const EXPLORER = "https://explore.overturemaps.org/";
export const MAP_CREDIT = "Overture Maps Foundation (overturemaps.org), with data from Meta, Microsoft, Foursquare, AllThePlaces and others";

export const mapPlaceUrl = (id: string, lat: number, lon: number) =>
  `${EXPLORER}?feature=places.place.${id}#17/${lat.toFixed(6)}/${lon.toFixed(6)}`;

/** A source that is not a list is the map or a website. The address says which. */
export const isMapUrl = (url: string) => url.startsWith(EXPLORER);

export function mapPosition(url: string): { lat: number; lon: number } | null {
  const match = isMapUrl(url) ? /#[\d.]+\/(-?[\d.]+)\/(-?[\d.]+)$/.exec(url) : null;
  return match ? { lat: Number(match[1]), lon: Number(match[2]) } : null;
}
