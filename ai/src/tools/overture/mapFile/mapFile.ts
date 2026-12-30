import { mkdir, readdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type DuckDBConnection, DuckDBInstance } from "@duckdb/node-api";
import type { StateName } from "@testabc/shared";
import type { Log } from "../../../core/log/log";
import { messageOf } from "../../../core/util/util";
import { mapMemory } from "../mapMemory/mapMemory";

/** Overture Maps publishes open files with every place in the world. We copy the places of one state, once, and search that copy. */
const BUCKET = "overturemaps-us-west-2";
const LIST_URL = `https://${BUCKET}.s3.us-west-2.amazonaws.com/?list-type=2&prefix=release/&delimiter=/`;
const CACHE = fileURLToPath(new URL("../../../../.cache/", import.meta.url));
const MAX_AGE_MS = 90 * 86_400_000;
const MAX_DOWNLOAD_MS = 20 * 60_000;
const LOG_EVERY_MS = 30_000;

/** West, south, east, north. The files have no reliable state column, so a box around the state is used. */
const BOXES: Record<StateName, readonly [number, number, number, number]> = {
  Telangana: [77.2, 15.8, 81.4, 19.95], "Andhra Pradesh": [76.7, 12.6, 84.8, 19.2],
  "Madhya Pradesh": [74.0, 21.0, 82.9, 26.9], Maharashtra: [72.6, 15.6, 80.9, 22.1],
};

const RELEASE = /release\/(\d{4}-\d{2}-\d{2}\.\d+)\//g;
export const newestOf = (listing: string): string | null => [...listing.matchAll(RELEASE)].map((match) => match[1] ?? "").sort().at(-1) ?? null;
/** "2026-12-16.0.parquet" is good for some months, because places change slowly. */
export const isFresh = (file: string, now: Date) => now.getTime() - Date.parse(file.slice(0, 10)) < MAX_AGE_MS;
export const quoted = (path: string) => `'${path.replaceAll("'", "''")}'`;

async function newestRelease(): Promise<string> {
  const response = await fetch(LIST_URL, { signal: AbortSignal.timeout(20_000) });
  const release = response.ok ? newestOf(await response.text()) : null;
  if (!release) throw new Error(`Overture Maps replied ${response.status}`);
  return release;
}

/** Writes the rows to a file. Only a complete file that can be read gets the real name, so a stopped download is never used. */
export async function saveRows(connection: DuckDBConnection, select: string, file: string): Promise<void> {
  const part = `${file}.part`;
  try {
    // The format is named, because DuckDB would choose CSV for a name that ends in ".part".
    await connection.run(`COPY (${select}) TO ${quoted(part)} (FORMAT parquet)`);
    const count = await connection.runAndReadAll(`SELECT count(*)::INTEGER FROM read_parquet(${quoted(part)})`);
    if (!count.getRows()[0]?.[0]) throw new Error("The downloaded map is empty");
    await rename(part, file);
  } catch (error) {
    await rm(part, { force: true });
    throw error;
  }
}

async function download(state: StateName, release: string, file: string): Promise<void> {
  const [west, south, east, north] = BOXES[state];
  // Many threads, because each one mostly waits for the network.
  const instance = await DuckDBInstance.create(":memory:", mapMemory({ memory_limit: "800MB", threads: "12" }));
  const connection = await instance.connect();
  const timer = setTimeout(() => connection.interrupt(), MAX_DOWNLOAD_MS);
  try {
    await connection.run(`SET extension_directory=${quoted(join(CACHE, "duckdb"))}; INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2'; SET preserve_insertion_order=false;`);
    await saveRows(connection, `
      SELECT id, names.primary AS name, phones, emails, websites, socials, addresses[1].freeform AS address, addresses[1].locality AS locality,
        addresses[1].postcode AS postcode, taxonomy.primary AS category, confidence, operating_status AS status, sources[1].dataset AS origin,
        bbox.xmin AS lon, bbox.ymin AS lat
      FROM read_parquet('s3://${BUCKET}/release/${release}/theme=places/type=place/*.parquet')
      WHERE bbox.xmin BETWEEN ${west} AND ${east} AND bbox.ymin BETWEEN ${south} AND ${north} AND addresses[1].country = 'IN' AND names.primary IS NOT NULL`, file);
  } finally {
    clearTimeout(timer);
    connection.closeSync();
    instance.closeSync();
  }
}

async function load(state: StateName, log: Log): Promise<string> {
  const folder = join(CACHE, "overture", state.toLowerCase().replaceAll(" ", "-"));
  await mkdir(folder, { recursive: true });
  const have = (await readdir(folder)).filter((name) => name.endsWith(".parquet")).sort().at(-1);
  if (have && isFresh(have, new Date())) return join(folder, have);

  const started = Date.now();
  // The log is also the sign of life of the run.
  const progress = setInterval(() => {
    void log("ok", `Still downloading the map of ${state}, ${Math.round((Date.now() - started) / 1000)} seconds so far`, { tool: "overture" }).catch(() => {});
  }, LOG_EVERY_MS);
  try {
    await log("started", `Downloading the open map of ${state}. This takes a few minutes, once; then it is kept on this computer`, { tool: "overture" });
    const release = await newestRelease();
    const file = join(folder, `${release}.parquet`);
    if (have !== `${release}.parquet`) await download(state, release, file);
    if (have && have !== `${release}.parquet`) await rm(join(folder, have), { force: true });
    await log("ok", `The map of ${state} is ready`, { tool: "overture", detail: { release }, durationMs: Date.now() - started });
    return file;
  } catch (error) {
    if (!have) throw error;
    await log("skipped", "The newer map could not be downloaded, so the older copy is used", { tool: "overture", detail: { error: messageOf(error) } });
    return join(folder, have);
  } finally {
    clearInterval(progress);
  }
}

const loading = new Map<StateName, Promise<string>>();
/** The path of the state's map file. Two runs that need the same state share one download. */
export function mapFile(state: StateName, log: Log): Promise<string> {
  const running = loading.get(state) ?? load(state, log).finally(() => loading.delete(state));
  loading.set(state, running);
  return running;
}
