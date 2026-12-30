import ExcelJS from "exceljs";

/** An .xlsx file is a zip, and a zip starts with "PK". */
export const isExcel = (body: Buffer) => body.subarray(0, 2).toString("latin1") === "PK";

function cellText(cell: ExcelJS.Cell): string {
  const value = cell.type === ExcelJS.ValueType.Formula ? cell.result : cell.value;
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") return "error" in value ? "" : cell.text;
  return String(value);
}

/** The rows of every visible sheet, one after the other. */
export async function readExcel(body: Buffer): Promise<string[][]> {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(new Uint8Array(body).buffer as ArrayBuffer);
  const rows: string[][] = [];
  for (const sheet of book.worksheets.filter((s) => s.state === "visible")) {
    sheet.eachRow((row) => {
      const cells = Array.from({ length: sheet.columnCount }, (_, i) => {
        const cell = row.getCell(i + 1);
        // Every cell of a merged block repeats the value, so keep only the first one.
        return cell.isMerged && cell.master !== cell ? "" : cellText(cell).replace(/\s+/g, " ").trim();
      });
      if (cells.some(Boolean)) rows.push(cells);
    });
  }
  return rows;
}
