import { expect, it, vi } from "vitest";
import { applyRecipe } from "../../../src/datasets/applyRecipe/applyRecipe";
import { extraFromRow, verifyExtra } from "../../../src/datasets/extraDetails/extraDetails";
import { verifyRecord } from "../../../src/datasets/verify/verify";
import { business, fakeFetcher, recipe, source } from "../../helpers/helpers";

const url = "https://list.example/list";
const read = async (html: string, over: Parameters<typeof recipe>[0]) => {
  const result = await applyRecipe(source(), recipe(over), { fetcher: fakeFetcher({ [url]: html }), runId: "r", log: vi.fn(async () => {}) });
  if (result.status !== "ok") throw new Error(result.status);
  return result.records.map((record) => record.metadata);
};
const row = "<tr><td>1</td><td>Surya Solar</td><td>Main Road</td><td>Warangal</td><td>9000000001</td><td>50 kW</td><td>-</td><td>ABCDE1234F</td><td>Ravi<br>Kumar</td></tr>";
const heads = ["S.No", "Name", "Address", "District", "Mobile", "Capacity", "Class", "PAN", "Contact person"];
const head = `<tr>${heads.map((name) => `<th>${name}</th>`).join("")}</tr>`;

it("keeps the columns without a field, one on each line, and never the PAN", async () => {
  expect(await read(`<table id="vendors">${head}${row}</table>`, {})).toEqual(["Capacity: 50 kW\nContact person: Ravi Kumar"]);
});

it("finds the headings when the recipe matches only the data rows", async () => {
  expect(await read(`<table id="vendors"><thead>${head}</thead><tbody>${row}</tbody></table>`, { rowSelector: "#vendors tbody tr", headerRows: 0 }))
    .toEqual(["Capacity: 50 kW\nContact person: Ravi Kumar"]);
});

it("reads cards that are not a table", async () => {
  const card = "<div class='card'><h3>Surya Solar</h3><p>Since 2015</p><p>Main Road</p></div>";
  const columns = { ...recipe().columns, name: "h3", address: null, district: null, phone: null };
  expect(await read(card, { rowSelector: ".card", headerRows: 0, columns })).toEqual(["Since 2015\nMain Road"]);
});

it("uses no label when the row does not line up with the headings", () =>
  expect(extraFromRow(["Surya", "50 kW"], ["Name", "Class", "Capacity"], new Set([0]), ["Surya"])).toBe("50 kW"));

const text = "Name Capacity\nSurya Solar 50 kW Ph 9000000001\nKiran Power 80 kW";
const extra = (metadata: string) => verifyExtra(business({ name: "Surya Solar", phone: "9000000001", metadata }), "Surya Solar 50 kW Ph 9000000001", text);

it("keeps only what is in the business's own entry", () => {
  expect(extra("Capacity: 50 kW\nCapacity: 80 kW\nAwards: Best of 2020\nPhone: 9000000001\nYears: 5")).toBe("Capacity: 50 kW");
});

it("drops a label that the model made up, but still uses it to spot a private number", () => {
  expect(extra("Quality: 50 kW")).toBe("50 kW");
  expect(extra("Bank account: 50 kW")).toBeNull();
});

it("may use the whole page when it is the business's own website", () => {
  const page = "Surya Solar\nWelcome\nCertificate: ISO 9001";
  const record = business({ name: "Surya Solar", evidenceText: "Surya Solar", metadata: "Certificate: ISO 9001" });
  expect(verifyRecord(record, page)?.metadata).toBeNull();
  expect(verifyRecord(record, page, { ownWebsite: true })?.metadata).toBe("Certificate: ISO 9001");
  // A label that we asked for stays, although the page says it in other words. The value must still be on the page.
  const asked = { ...record, metadata: "Certificates: ISO 9001\nEmployees: 40" };
  expect(verifyRecord(asked, page, { ownWebsite: true })?.metadata).toBe("Certificates: ISO 9001");
});
