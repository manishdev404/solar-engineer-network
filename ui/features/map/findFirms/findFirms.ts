import type { MapSearch, MapSearchResult } from "@testabc/shared";
import { api } from "@/lib/api/api";

export type Firm = Extract<MapSearchResult, { ready: true }>["firms"][number];
/** With the place it belongs to, because the form can already show another one. */
export interface FoundFirms { search: MapSearch; firms: Firm[] }

const PAUSE_MS = 2_000;
/** The server answers after 20 seconds at the latest, so this is about half an hour. */
const MAX_TRIES = 90;

/** The first search in a state waits for the download of its map. `onDownload` says when that begins and ends. */
export async function findFirms(search: MapSearch, onDownload: (busy: boolean) => void): Promise<FoundFirms> {
  try {
    for (let tries = 0; tries < MAX_TRIES; tries++) {
      const answer = await api.searchMap(search);
      if (answer.ready) return { search, firms: answer.firms };
      onDownload(true);
      await new Promise((done) => setTimeout(done, PAUSE_MS));
    }
  } finally {
    onDownload(false);
  }
  throw new Error(`The map of ${search.state} is still not ready. Please search again later.`);
}
