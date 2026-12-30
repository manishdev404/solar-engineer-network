import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DuckDBInstance } from "@duckdb/node-api";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { type OpenMap, openMap } from "../../../../src/tools/overture/openMap/openMap";

const store = vi.hoisted(() => ({ file: "" }));
vi.mock("../../../../src/tools/overture/mapFile/mapFile", () => ({ mapFile: async () => store.file, quoted: (path: string) => `'${path}'` }));

const folder = mkdtempSync(join(tmpdir(), "map-"));
let map: OpenMap;
beforeAll(async () => {
  store.file = join(folder, "small.parquet");
  const connection = await (await DuckDBInstance.create(":memory:")).connect();
  await connection.run(`COPY (SELECT id, name, phones::VARCHAR[] AS phones, emails::VARCHAR[] AS emails, websites::VARCHAR[] AS websites, NULL::VARCHAR[] AS socials,
      address, locality, postcode, category, 0.5::DOUBLE AS confidence, status, 'meta' AS origin, 79.6::FLOAT AS lon, 17.9::FLOAT AS lat FROM (VALUES
    ('a', 'Orugallu Solar', ['+919059700497'], ['Orugallu@x.in'], ['http://www.orugallu.in/'], 'Kakaji Colony,\\r\\nRoad 2', 'Warangal', '506001', 'solar_installation', NULL),
    ('b', 'E-Mug Energy Pvt. Ltd', NULL, NULL, NULL, NULL, 'Hyderabad', '500033', NULL, 'open'),
    ('c', 'Closed Solar', ['+919000000009'], NULL, NULL, NULL, 'Hyderabad', '500033', 'solar_installation', 'permanently_closed'),
    ('d', 'Tea Stall', ['+919000000008'], NULL, NULL, NULL, 'Hyderabad', '500033', 'cafe', NULL)
  ) t(id, name, phones, emails, websites, address, locality, postcode, category, status)) TO '${store.file}'`);
  map = await openMap("Telangana", vi.fn(async () => {}));
}, 30_000);
afterAll(() => { map.close(); rmSync(folder, { recursive: true }); });

const lead = (name: string, over = {}) => ({ name, phone: null, email: null, website: null, address: null, district: null, pincode: null, ...over });

it("finds a company by phone, email, website, or name and place", async () => {
  for (const known of [{ phone: "9059700497" }, { email: "orugallu@x.in" }, { website: "https://orugallu.in" }, { pincode: "506001" }]) {
    expect((await map.find(lead("M/s Orugallu Solar", known)))?.place.id, JSON.stringify(known)).toBe("a");
  }
  expect((await map.find(lead("M/s. e-mug Energy Private Limited", { address: "Banjara Hills, Hyderabad" })))?.place.id).toBe("b");
});

it("finds nothing for an unknown or a closed company, and never fails on odd names", async () => {
  expect(await map.find(lead("Closed Solar", { phone: "9000000009" }))).toBeNull();
  expect(await map.find(lead("Unknown Solar", { pincode: "506001" }))).toBeNull();
  for (const name of ["Pvt Ltd", "'; DROP TABLE keys; --", "%"]) expect(await map.find(lead(name))).toBeNull();
});

it("lists the solar companies", async () => {
  // The line break in its address is written out in the file.
  expect((await map.solar()).map((place) => [place.id, place.address])).toEqual([["a", "Kakaji Colony, Road 2"]]);
});
