import type { Language } from "../../common/common";
import type { StateName } from "../../places/places";

export type Regional = Exclude<Language, "en">;
const BY_STATE: Record<StateName, Regional> = { Telangana: "te", "Andhra Pradesh": "te", Maharashtra: "mr", "Madhya Pradesh": "hi" };

/** The language of most companies of a segment. Hindi where we have no language of our own for the state. */
export function regionalOf(states: (string | null)[]): Regional {
  const counts = new Map<Regional, number>();
  for (const state of states) {
    const language = BY_STATE[state as StateName];
    if (language) counts.set(language, (counts.get(language) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "hi";
}
