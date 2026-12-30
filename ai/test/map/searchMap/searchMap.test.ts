import { mapAnswerSchema } from "@testabc/shared";
import { beforeEach, expect, it, vi } from "vitest";
import { searchMap } from "../../../src/map/searchMap/searchMap";
import { mapFile } from "../../../src/tools/overture/mapFile/mapFile";
import { openMap } from "../../../src/tools/overture/openMap/openMap";
import { mapPlace } from "../../helpers/helpers";

vi.mock("../../../src/core/backendClient/backendClient", () => ({ backend: {} }));
vi.mock("../../../src/tools/overture/mapFile/mapFile", () => ({ mapFile: vi.fn() }));
vi.mock("../../../src/tools/overture/openMap/openMap", () => ({ openMap: vi.fn() }));
const close = vi.fn();
const places = [
  mapPlace({ id: "a", name: "Kothrud Solar", postcode: "411038" }), mapPlace({ id: "b", name: "Camp Solar", postcode: "411001", phones: ["+919000000001"] }),
  mapPlace({ id: "c", name: "No Pin Solar", locality: "Pune" }), mapPlace({ id: "d", name: "Nagpur Solar", postcode: "440001" }),
];
const pune = { state: "Maharashtra" as const, district: "Pune", pincode: null };
const idsOf = (answer: Awaited<ReturnType<typeof searchMap>>) => (answer.ready ? answer.firms.map((firm) => firm.placeId) : null);
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(mapFile).mockResolvedValue("file");
  vi.mocked(openMap).mockResolvedValue({ find: vi.fn(), close, solar: async () => places });
});

it("gives the whole district, or only one PIN code, and closes the map", async () => {
  const answer = await searchMap(pune);
  expect(idsOf(answer)).toEqual(["b", "a", "c"]);
  expect(mapAnswerSchema.parse(answer)).toEqual(answer);
  expect(idsOf(await searchMap({ ...pune, pincode: "411038" }))).toEqual(["a"]);
  expect(close).toHaveBeenCalledTimes(2);
});

it("says that it is not ready while the map is downloaded, and does not open it", async () => {
  vi.mocked(mapFile).mockReturnValue(new Promise(() => {}));
  expect(await searchMap(pune, 10)).toEqual({ ready: false });
  expect(openMap).not.toHaveBeenCalled();
});

it("tells why a download failed", async () => {
  vi.mocked(mapFile).mockRejectedValue(new Error("Overture Maps replied 503"));
  await expect(searchMap(pune)).rejects.toThrow("503");
});
