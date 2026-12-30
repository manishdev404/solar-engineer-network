/** Where one company stands in a campaign. It is in exactly one group, so the numbers always add up. */
export const MEMBER_GROUPS = ["not_sent", "prepared", "waiting", "undecided", "interested", "joined", "declined"] as const;
export type MemberGroup = (typeof MEMBER_GROUPS)[number];
export const GROUP_LABELS: Record<MemberGroup, string> = {
  not_sent: "Not sent yet", prepared: "Prepared, not sent", waiting: "No response yet", undecided: "Undecided or asking", interested: "Interested", joined: "Joined", declined: "Declined",
};

export interface MemberState { status: string; response: string | null; optedOut: boolean; closedAs: string | null }

const NOT_CLEAR = ["undecided", "question", "unclear"];

/** The first rule that fits wins. What they wrote counts more than a click on the link. */
export function memberGroup({ status, response, optedOut, closedAs }: MemberState): MemberGroup {
  if (optedOut || status === "opted_out" || response === "not_interested" || closedAs === "declined") return "declined";
  if (status === "joined" || closedAs === "success") return "joined";
  if (response && NOT_CLEAR.includes(response)) return "undecided";
  if (response === "interested" || status === "opened") return "interested";
  if (status === "sent" || status === "ignored") return "waiting";
  return status === "held" ? "prepared" : "not_sent";
}

/** A company and the test copy that has its conversation are one company. The copy stays, because it knows where they stand. */
export function oneForEach<T>(members: T[], of: (member: T) => { id: string; copy_of: string | null }): T[] {
  const copied = new Set(members.map((member) => of(member).copy_of).filter(Boolean));
  return members.filter((member) => !copied.has(of(member).id));
}

export function countGroups(members: MemberState[]): Record<MemberGroup, number> {
  const counts = Object.fromEntries(MEMBER_GROUPS.map((group) => [group, 0])) as Record<MemberGroup, number>;
  for (const member of members) counts[memberGroup(member)]++;
  return counts;
}
