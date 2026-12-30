import { DuckDBInstance, listValue } from "@duckdb/node-api";
import { type StateName, turns } from "@testabc/shared";
import type { Log } from "../../../core/log/log";
import { companyWords } from "../companyName/companyName";
import { mapFile, quoted } from "../mapFile/mapFile";
import { mapMemory } from "../mapMemory/mapMemory";
import { hostOf, type Known, type Match, matchByContact, matchByName } from "../matchPlace/matchPlace";
import { last10, type MapPlace, mapPlaceSchema, ownWebsite } from "../placeRecord/placeRecord";

/** Only what is searched is kept in memory, in the way that we write it. The other details stay in the file. */
const KEYS = String.raw`
  id, category,
  regexp_replace(lower(name), '[^\p{L}\p{M}\p{N}]', '', 'g') AS name,
  list_transform(coalesce(phones, []), lambda p: right(regexp_replace(p, '\D', '', 'g'), 10)) AS phones,
  list_transform(coalesce(emails, []), lambda e: lower(e)) AS emails,
  list_transform(coalesce(websites, []), lambda w: regexp_extract(lower(w), '^(?:https?://)?(?:www\.)?([^/:?#]+)', 1)) AS hosts`;
const MAX_ROWS = 2000;
/** The start of a word is enough to find it. "Energies" and "energy" differ only at the end. */
const START_OF_WORD = 5;
/** Stands for a contact we do not have. No place has it. */
const NOTHING = "none";

export interface OpenMap {
  find: (lead: Known) => Promise<Match | null>;
  /** Every place that may be a solar company. The caller looks at the names more closely. */
  solar: () => Promise<MapPlace[]>;
  close: () => void;
}

/** Searches in the copy of the map on this computer, so it costs nothing and sends nothing about a company to anyone. */
export async function openMap(state: StateName, log: Log): Promise<OpenMap> {
  const file = quoted(await mapFile(state, log));
  const instance = await DuckDBInstance.create(":memory:", mapMemory({ memory_limit: "1GB", threads: "2" }));
  const connection = await instance.connect();
  await connection.run(`CREATE TABLE keys AS SELECT ${KEYS} FROM read_parquet(${file}) WHERE status IS DISTINCT FROM 'permanently_closed'`);

  const ask = async (where: string, values: Parameters<typeof connection.runAndReadAll>[1] = []): Promise<MapPlace[]> => {
    // A join, because comparing a long list of ids with every row of the file takes half a minute for a big state.
    const reader = await connection.runAndReadAll(`SELECT * FROM read_parquet(${file}) WHERE id IN (SELECT id FROM keys WHERE ${where} LIMIT ${MAX_ROWS})`, values);
    return mapPlaceSchema.array().parse(reader.getRowObjectsJson());
  };
  // One connection answers one question at a time. A look takes a moment, and saving what it finds takes longer.
  const inTurn = turns();
  return {
    find: (lead) => inTurn(["find"], async () => {
      const host = hostOf(lead.website && ownWebsite([lead.website]));
      const contacts = [lead.phone && last10(lead.phone), lead.email?.toLowerCase(), host].map((value) => listValue([value || NOTHING]));
      const byContact = matchByContact(lead, await ask("list_has_any(phones, $1) OR list_has_any(emails, $2) OR list_has_any(hosts, $3)", contacts));
      if (byContact) return byContact;
      const words = companyWords(lead.name).map((word) => word.slice(0, START_OF_WORD));
      return words.length === 0 ? null : matchByName(lead, await ask(words.map((_, i) => `contains(name, $${i + 1})`).join(" AND "), words));
    }),
    solar: () => ask("regexp_matches(name, 'solar|photovolt|renewable') OR category = 'solar_installation'"),
    close() {
      connection.closeSync();
      instance.closeSync();
    },
  };
}
