import { expect, it } from "vitest";
import { replyText } from "../../../src/modules/emails/replyText/replyText";

it("keeps only the new words of a reply", () => {
  for (const quoted of [
    "On Tue, 29 Dec 2026 at 10:00, Test ABC <a@b.in> wrote:\n> Hello", "On Tue, 29 Dec 2026 at 10:00, Test ABC Engineer Network\n<a@b.in> wrote:\n\nHello",
    "-----Original Message-----\nHello", "________________________________\nFrom: A", "From: A <a@b.in>\nSent: Tuesday\nHello", "> Hello",
  ]) expect(replyText(`Yes, we are interested.\r\nCall me.\r\n\r\n${quoted}`), quoted).toBe("Yes, we are interested.\nCall me.");
});
it("does not cut normal sentences", () => {
  const text = "On Monday I am free.\nFrom: Pune we can come.";
  expect(replyText(text)).toBe(text);
});
