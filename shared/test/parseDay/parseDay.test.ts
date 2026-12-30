import { expect, it } from "vitest";
import { parseDay } from "../../src/index";

it.each([
  ["2025-03-12", "2025-03-12"], ["12/03/2025", "2025-03-12"], ["1.4.24", "2024-04-01"], ["12 - 03 - 2025", "2025-03-12"],
  ["12-Mar-25", "2025-03-12"], ["3rd September, 2023", "2023-09-03"], [" 5 Jan 2024 ", "2024-01-05"],
])("reads %s with the day first", (text, day) => expect(parseDay(text)).toBe(day));

it.each([null, "", "2024-25", "March 2025", "31/02/2025", "12/13/2025", "12 Foo 2025", "12/03/2025 to 12/03/2027"])("does not guess a day from %s", (text) => expect(parseDay(text)).toBeNull());
