import { expect, it } from "vitest";
import { mayHaveDateSince } from "../../../src/nodes/analyst/recentDate/recentDate";

const has = (text: string) => mayHaveDateSince(text, new Date("2024-12-29"), new Date("2026-12-29"));

it("sees every way a recent date is written", () => {
  for (const text of ["on 12 March 2026", "12/03/25", "05-24", "Jan 25", "Mar. '26", "मार्च 25", "FY 2025-26", "© 2020 ABC. Updated 2026-01-02"]) expect(has(text), text).toBe(true);
});

it("does not ask the AI when there is no recent date", () => {
  for (const text of ["", "Since 1998, awarded in 2015", "Copyright © 2026 ABC", "© 2019-2026", "25 years of warranty", "Call 9820251234", "over 26 plants"]) expect(has(text), text).toBe(false);
});
