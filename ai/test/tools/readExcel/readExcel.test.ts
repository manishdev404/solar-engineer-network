import ExcelJS from "exceljs";
import { expect, it } from "vitest";
import { isExcel, readExcel } from "../../../src/tools/readExcel/readExcel";

it("reads all visible sheets, with numbers, dates, formulas, links and merged cells as text", async () => {
  const book = new ExcelJS.Workbook();
  const one = book.addWorksheet("One");
  one.addRow(["Name", "Phone", "Valid till", "Total", "Site"]);
  one.addRow(["Surya  Solar", 9876543210, new Date("2027-03-31"), { formula: "1+1", result: 2 }, { text: "surya.in", hyperlink: "https://surya.in" }]);
  one.addRow(["Zone A"]);
  one.mergeCells("A3:C3");
  book.addWorksheet("Two").addRow(["Kiran"]);
  book.addWorksheet("Hidden", { state: "hidden" }).addRow(["secret"]);
  const body = Buffer.from(await book.xlsx.writeBuffer());
  expect(isExcel(body)).toBe(true);
  expect(await readExcel(body)).toEqual([
    ["Name", "Phone", "Valid till", "Total", "Site"], ["Surya Solar", "9876543210", "2027-03-31", "2", "surya.in"],
    ["Zone A", "", "", "", ""], ["Kiran"],
  ]);
});
