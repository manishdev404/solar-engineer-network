import { expect, it } from "vitest";
import { entryOnPage, quote } from "../../../src/datasets/quote/quote";

const page = "17 TSRE180068\nM/s. Sunrise Technologies\nPLOT NO:32, Yellandu ‘X’ Road,\nHyderabad – 500037\n040–65743813";

it("finds a passage that a model wrote with other signs, and gives the page's own writing", () => {
  expect(quote(page, "M/s Sunrise Technologies PLOT NO 32")).toBe("M/s. Sunrise Technologies\nPLOT NO:32");
  expect(quote(page, "Yellandu 'X' Road, Hyderabad - 500037")).toBe("Yellandu ‘X’ Road,\nHyderabad – 500037");
  expect(quote(page, "040-65743813")).toBe("040–65743813");
});
it("never accepts another letter or digit, or a passage with a part left out", () => {
  expect(quote(page, "Sunrise Technologies PLOT NO:33")).toBeNull();
  expect(quote(page, "Sunrise Technology")).toBeNull();
  expect(quote(page, "Sunrise Technologies Hyderabad")).toBeNull();
  expect(quote(page, " –.")).toBeNull();
});
it("works with letters that are longer than one sign", () =>
  expect(quote("𝐀 İzmir Solar – श्री सोलर!", "izmir solar - श्री सोलर")).toBeNull());

const entry = "78 TSRE230313\nM/s. KAKATIYA ENERGIES\nH.NO:-12-4-161,1ST FLOOR,\nSRIRAM REDDY HOSPITAL\nBUILDING,RA-\nM NAGAR X ROAD,\nHANAMKONDA-506001\n8125801257\nkakatiya@gm\nail.com";
const other = "79 TSRE230314\nM/s. OTHER FIRM\nMain Road, Warangal\n9000000009\nother@firm.in";

const both = `${entry}\n${other}`;

it("finds the entry of a firm by its name and its own contact, however badly it was copied", () => {
  expect(entryOnPage(both, "M/s KAKATIYA ENERGIES", ["81258 01257"], ["M/s. OTHER FIRM"])).toBe(entry.slice(entry.indexOf("M/s."), entry.indexOf("\nkakatiya@")));
  expect(entryOnPage(both, "Kakatiya Energies", ["8125801257", "kakatiya@gmail.com"], [])).toBe(entry.slice(entry.indexOf("KAKATIYA")));
});
it("never takes the contact of the next firm, an invented one, or a firm that is not there", () => {
  expect(entryOnPage(both, "KAKATIYA ENERGIES", ["9000000009"], ["OTHER FIRM"])).toBeNull();
  expect(entryOnPage(both, "KAKATIYA ENERGIES", ["9123456789", ""], ["OTHER FIRM"])).toBeNull();
  expect(entryOnPage(both, "INVENTED SOLAR", ["8125801257"], [])).toBeNull();
  expect(entryOnPage(`KAKATIYA ENERGIES\n${"long text ".repeat(80)}8125801257`, "KAKATIYA ENERGIES", ["8125801257"], [])).toBeNull();
});
