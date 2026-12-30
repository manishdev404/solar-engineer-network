import type { MapAnswer, MapFirm, MapSearch } from "@testabc/shared";
import { logger } from "../../core/log/log";
import { mapFile } from "../../tools/overture/mapFile/mapFile";
import { openMap } from "../../tools/overture/openMap/openMap";
import { solarFirms } from "../solarFirms/solarFirms";

/** A person waits for the answer, so a longer download goes on without them and the screen asks again. */
const WAIT_MS = 20_000;

/** The solar companies of the chosen place, straight from the map. Nothing is saved and no AI is used. */
export async function firmsOnMap({ state, district, pincode }: MapSearch): Promise<MapFirm[]> {
  const map = await openMap(state, logger(null, "map"));
  try {
    return solarFirms(await map.solar(), state, [district])
      .filter(({ record }) => !pincode || record.pincode === pincode)
      .map(({ place, record }) => ({ placeId: place.id, business: record }));
  } finally {
    map.close();
  }
}

/** The map of a state is downloaded once, which takes minutes. Until then the answer is that it is not ready. */
export async function searchMap(search: MapSearch, waitMs = WAIT_MS): Promise<MapAnswer> {
  let timer: NodeJS.Timeout | undefined;
  const wait = new Promise<false>((done) => { timer = setTimeout(() => done(false), waitMs); });
  const ready = await Promise.race([mapFile(search.state, logger(null, "map")).then(() => true), wait]).finally(() => clearTimeout(timer));
  return ready ? { ready, firms: await firmsOnMap(search) } : { ready };
}
