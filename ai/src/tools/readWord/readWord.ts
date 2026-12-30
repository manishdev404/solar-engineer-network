import mammoth from "mammoth";

/** A Word file is a zip, like an Excel file, but it has this part inside. The names in a zip are not compressed. */
export const isWord = (body: Buffer) => body.subarray(0, 2).toString("latin1") === "PK" && body.includes("word/document.xml");

/** The text and the tables as a simple web page, so that a Word file is read like any other page. Pictures are left out. */
export async function readWord(body: Buffer): Promise<string> {
  const { value } = await mammoth.convertToHtml({ buffer: body }, { convertImage: mammoth.images.imgElement(async () => ({ src: "" })) });
  return `<html><body>${value}</body></html>`;
}
