"use client";
import { type MapSearch, STATES } from "@testabc/shared";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { PlaceSelect } from "@/components/PlaceSelect/PlaceSelect";
import { completePincode, type Place } from "@/lib/places/places";
import { useKept, useKeptInMemory } from "@/lib/useKept/useKept";
import { useLoad } from "@/lib/useLoad/useLoad";
import { FirmResult } from "../FirmResult/FirmResult";
import { findFirms } from "../findFirms/findFirms";

const START: Place = { state: STATES[0], district: "", pincode: "" };

/** Null while the place is not complete: a district is needed, and a PIN code must have 6 digits or be empty. */
function searchOf({ state, district, pincode }: Place): MapSearch | null {
  const known = STATES.find((name) => name === state);
  if (!known || !district || (pincode && !completePincode(pincode))) return null;
  return { state: known, district, pincode: pincode || null };
}

/** The solar companies of a district or a PIN code, from the open map. Searching is free and saves nothing. */
export function MapView() {
  const [place, setPlace] = useKept("map.place", START);
  const [search, setSearch] = useKept<MapSearch | null>("map.search", null);
  const [downloading, setDownloading] = useKeptInMemory("map.downloading", "");
  const key = JSON.stringify(search);
  const { data, error, reload } = useLoad(`map${key}`, async () => (search ? findFirms(search, (waiting) => setDownloading(waiting ? search.state : "")) : null));
  const wanted = searchOf(place);
  const waiting = search !== null && downloading === search.state;
  const busy = waiting || (search !== null && !error && JSON.stringify(data?.search) !== key);
  const start = () => (JSON.stringify(wanted) === key ? void reload() : setSearch(wanted));
  return (
    <>
      <h1>Map extraction</h1>
      <p className="muted">Finds solar companies on the open map. Choose a district, and a PIN code if you want only that area. Searching uses no AI and saves nothing.</p>
      <div className="row filters">
        <PlaceSelect value={place} onChange={setPlace} states={STATES} />
        <button className="primary" disabled={busy || !wanted} title={wanted ? undefined : "Choose a district first"} onClick={start}>{busy ? "Searching…" : "Search"}</button>
      </div>
      {waiting && <p role="status">The map of {search.state} is being downloaded. This takes a few minutes, only the first time. The search goes on by itself.</p>}
      <ErrorText>{busy ? null : error}</ErrorText>
      {data && !busy && <FirmResult found={data} />}
    </>
  );
}
