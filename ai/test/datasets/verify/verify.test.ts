import { expect, it } from "vitest";
import { verifyRecord } from "../../../src/datasets/verify/verify";
import { business } from "../../helpers/helpers";

const entry = "M/s. Assure Energy\n#51, Aruna Enclave,\nSec'bad\n040-40145011\n/ 9866244157\nassure@gma\nil.com\nvpr@assure.in";
const check = (over: object) => verifyRecord(business({ name: "M/s. Assure Energy", evidenceText: entry, ...over }), `${entry}\nOther firm 9000000009`);

it("keeps every phone and email that the entry really has, however the page prints them", () =>
  expect(check({ phone: "040-40145011, 98662 44157", email: "assure@gmail.com vpr@assure.in", address: "#51, Aruna Enclave,\nSec'bad" }))
    .toMatchObject({ phone: "040-40145011, 98662 44157", email: "assure@gmail.com, vpr@assure.in", address: "#51, Aruna Enclave, Sec'bad" }));

it("drops an invented number and one of a neighbour, and keeps the right one beside it", () => {
  expect(check({ phone: "9866244157, 9000000009" })?.phone).toBe("9866244157");
  expect(check({ phone: "9111111111", email: "x@y.in" })).toMatchObject({ phone: null, email: null });
});

it("drops an entry without a name", () => expect(check({ name: " " })).toBeNull());

it("keeps a firm when the model wrote other signs, and stores the page's own writing", () => {
  const page = "17 TSRE1\nM/s. Sunrise Technologies\nYellandu ‘X’ Road,\nKhammam – 507002\n040–65743813";
  const record = verifyRecord({ ...business(), name: "M/s Sunrise Technologies", address: "Yellandu 'X' Road, Khammam - 507002", phone: "040-65743813",
    evidenceText: "M/s Sunrise Technologies Yellandu 'X' Road, Khammam - 507002 040-65743813" }, page);
  expect(record).toMatchObject({ address: "Yellandu ‘X’ Road, Khammam – 507002", phone: "040-65743813" });
  expect(page).toContain(record?.evidenceText);
});

it("completes an email that the page breaks over two lines, and never invents an ending", () => {
  const emailOf = (page: string, email: string) => verifyRecord({ ...business(), name: "Surya", email, evidenceText: `Surya\n${email}` }, page)?.email;
  expect(emailOf("Surya\nsurya365@gm\nail.com\n71 TSRE2", "surya365@gm")).toBe("surya365@gmail.com");
  expect(emailOf("Surya\nsurya@gmail\n. com\n67 TSRE2", "surya@gmail")).toBe("surya@gmail.com");
  expect(emailOf("Surya\ninfo@surya.co.in 72", "info@surya.co.in")).toBe("info@surya.co.in");
  expect(emailOf("Surya\nsurya@gmail\n67 TSRE2", "surya@gmail")).toBe("surya@gmail");
});

it("reads an answer that has the signs \\n in place of line breaks", () => {
  const page = "M/s. NATURAL ENERGIES\nH.NO: 2-1-495, Near ku 'x road,\nHanamkonda – 506009\n9392389113\ninfo@naturalenergiess.com";
  const record = verifyRecord({ ...business(), name: "M/s. NATURAL ENERGIES", phone: "9392389113", address: "H.NO: 2-1-495, Near ku 'x road,\\nHanamkonda – 506009",
    evidenceText: page.replaceAll("\n", "\\n") }, page);
  expect(record).toMatchObject({ phone: "9392389113", address: "H.NO: 2-1-495, Near ku 'x road, Hanamkonda – 506009", evidenceText: page });
});

it("leaves out the serial number of another entry above the name", () => {
  const page = "62 TSRE220267\nM/s. SILRES ENERGY\nChennai\n9677079258\n63 TSRE220268\nM/s. NATURAL ENERGIES\nHanamkonda\n9392389113";
  const record = verifyRecord({ ...business(), name: "M/s. SILRES ENERGY", phone: "9677079258", metadata: "Regn. No.: TSRE220268",
    evidenceText: "63 TSRE220268\nM/s. SILRES ENERGY\nChennai\n9677079258" }, page);
  expect(record).toMatchObject({ phone: "9677079258", metadata: null, evidenceText: "M/s. SILRES ENERGY\nChennai\n9677079258" });
});
