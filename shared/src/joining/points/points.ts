/** Every points number in the product. */
export const POINTS = { join: 50, completeSkills: 20, referralJoins: 100 } as const;

/** Highest first. Shown on the leaderboard next to the points. */
export const BENEFITS = [
  { from: 250, label: "Gold member" },
  { from: 120, label: "Silver member" },
  { from: 0, label: "Member" },
] as const;

export const benefitFor = (points: number): string =>
  BENEFITS.find((level) => points >= level.from)?.label ?? "Member";

/** The next level and how many points are missing, or null at the top. */
export function nextBenefit(points: number): { label: string; missing: number } | null {
  const next = BENEFITS.filter((level) => level.from > points).at(-1);
  return next ? { label: next.label, missing: next.from - points } : null;
}
