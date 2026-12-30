import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DuckDBInstance } from "@duckdb/node-api";
import { expect, it } from "vitest";
import { isFresh, newestOf, quoted, saveRows } from "../../../../src/tools/overture/mapFile/mapFile";

it("finds the newest release, keeps a copy for some months, and quotes a path", () => {
  const listing = "<Prefix>release/2026-11-18.0/</Prefix><Prefix>release/2026-12-16.0/</Prefix><Prefix>release/2026-12-16.1/</Prefix>";
  expect(newestOf(listing)).toBe("2026-12-16.1");
  expect(newestOf("<Error/>")).toBeNull();
  expect(isFresh("2026-12-16.0.parquet", new Date("2026-12-29"))).toBe(true);
  expect(isFresh("2026-06-17.0.parquet", new Date("2026-12-29"))).toBe(false);
  expect(quoted("/a'b/c")).toBe("'/a''b/c'");
});

it("gives the real name only to a finished map file that can be read", async () => {
  const folder = await mkdtemp(join(tmpdir(), "map-"));
  const instance = await DuckDBInstance.create(":memory:");
  const connection = await instance.connect();
  try {
    const file = join(folder, "2026-12-16.0.parquet");
    await expect(saveRows(connection, "SELECT 1 AS id WHERE false", file)).rejects.toThrow("empty");
    await expect(saveRows(connection, "SELECT id FROM nowhere", file)).rejects.toThrow();
    expect(await readdir(folder)).toEqual([]);
    await saveRows(connection, "SELECT 'a' AS id, ['+91 90000 00001'] AS phones", file);
    expect(await readdir(folder)).toEqual(["2026-12-16.0.parquet"]);
    // "PAR1" is how every parquet file starts and ends.
    expect((await readFile(file)).subarray(0, 4).toString()).toBe("PAR1");
  } finally {
    connection.closeSync();
    instance.closeSync();
    await rm(folder, { recursive: true, force: true });
  }
});
